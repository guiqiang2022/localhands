# 上传图片统一压缩为 WebP（≤1 MiB）设计

日期：2026-12-26
状态：已获用户选择（统一转为 WebP）

## 背景与目标

用户上传的图片原本在通过 ≤5 MiB 与魔数校验后直接写入 Cloud Storage：提供者作品图和预订工作对象照片保留原格式、原大小；评价成果照和前照副本只做基础重编码，输出仍可能接近 5 MiB。用户希望降低存储开销，在上传内容保存到服务端 Storage 之前压缩到 1 MiB 以内。

用户选择的方案是**所有新上传图片统一转为 WebP**，而不是保留原格式。

## 范围

写入 Storage 的所有用户图片来源都必须走同一压缩入口：

1. 提供者服务作品图（`PUT /api/provider/profile` 的 `photo:<clientKey>`）。
2. 预订工作对象照片（`POST /api/bookings` multipart 的 `photo`，包括原始私有文件）。
3. 评价成果照片（`POST /api/bookings/[id]/review` 的 `photos`）。
4. 评价发布时的前照副本（从预订私有照片生成的公开 before 副本）。

不回溯改写已存在的 Storage 对象；已验证生产现有 2 张作品图总量 878,722 bytes，单张 < 1 MiB。旧 jpg/png/webp 文件和旧评价读取保持兼容。

## 输入与输出

- 用户上传仍接受 JPEG / PNG / WebP，原始文件上限仍为 **5 MiB**（5 × 1024 × 1024 bytes），并继续做声明 MIME、魔数与大小验证。
- 服务器在 `validateImageBytes` 通过后、任何 `saveImage` 调用之前，用 sharp 解码并输出 **WebP**。
- 存储对象的内容类型固定为 `image/webp`，路径扩展名固定为 `.webp`；`workPhotoContentType`、`photoContentType`、存储元数据与实际字节保持一致。
- 最终输出必须 **≤1 MiB**（1,048,576 bytes）。1 MiB 为压缩目标硬上限，不是对用户的原始上传限制。
- 自动按 EXIF orientation 旋转，保留宽高比，不放大；默认移除 EXIF/GPS/其他元数据。
- 算法：以最长边 2048 px 为起点，尝试 WebP 质量档（82、70、58、46）；若仍超过 1 MiB，则把最长边按 0.75 比例缩小并重复，直到 ≤1 MiB。若低到最小安全尺寸仍无法产出（例如不可解码输入），返回 `INVALID_IMAGE` 或 `IMAGE_TOO_LARGE` 的 `ApiError`，不写入 Storage。
- 任何压缩/解码失败都发生在 Storage 写入之前，且会进入现有清理逻辑；不产生半公开对象。

## 统一入口与调用方

在 `src/lib/server/image-processing.ts` 提供：

```ts
export const MAX_STORED_IMAGE_BYTES = 1024 * 1024;
export async function compressImageForStorage(
  bytes: Uint8Array,
  declaredType: string | undefined,
  field?: string,
): Promise<{ bytes: Buffer; contentType: "image/webp" }>;
```

该函数先调用 `validateImageBytes`（保证原输入类型/大小/魔数），再循环压缩；它取代现有的 `sanitizePublicImage` 导出和调用。

调用顺序：

- `provider/profile` route：对每个 `photo:<clientKey>` 调 `compressImageForStorage(bytes, file.type, services.i.photo)`，用返回的 `.webp` bytes/contentType 生成 `providerWorkPath` 并 `saveImage`；旧图替换/失败清理逻辑不变。
- `bookings` route：对 multipart `photo` 调 `compressImageForStorage(bytes, file.type, "photo")`，把返回的 WebP bytes/contentType 作为 `PreparedBookingPhoto` 交给 `createBooking`；`createBooking` 仍是上传后事务、失败清理。预订无照片 JSON 路径不变。
- `review` route：成果照片直接调 `compressImageForStorage(bytes, file.type, "photos")`；有预订前照时读取其私有 bytes，再用其存储 content-type 调 `compressImageForStorage` 生成公开 before 副本；两者都通过 `reviewPhotoPath(..., "image/webp")` 保存。
- `storage.ts` 的 `validateImageBytes` 仍保留用于输入验证；不再有绕过压缩直接调用 `saveImage` 的上传路径。

## 已有数据与界面提示

- 已有 jpg/png/webp 文件不迁移；读取时继续以 Storage 实际 contentType 返回，前端 `<Image>` 支持。
- 更新三处图片帮助文案（提供者作品图、预订工作对象照片、评价成果照片）中英文：原始文件可为 JPEG/PNG/WebP 且 ≤5 MiB，上传后会压缩并转为 WebP，以 ≤1 MiB 保存。
- README 图片/存储说明更新为统一 WebP ≤1 MiB，并记录历史文件不回溯。
- 不需要新增客户端压缩库或新依赖；继续使用已直接依赖的 sharp，在 Node 服务端处理。

## 测试与验证

- 单元 `image-processing.test.ts` 重写：
  - EXIF/GPS/方向元数据的 JPEG 输入 → 输出 contentType/format 必须为 `image/webp`，元数据去除，方向归一化，宽高比保留。
  - 透明 PNG 输入 → 输出仍为 WebP，alpha/透明度保留。
  - 高噪声大图（输入 ≤5 MiB，质量压缩后原本可能 >1 MiB）经过循环后 `output.bytes.length <= 1_048_576`、`metadata.format === "webp"`、最长边 ≤2048。
  - 不可解码/超过 5 MiB 原始输入返回原有 `INVALID_IMAGE` / `IMAGE_TOO_LARGE` 与 field。
- 集成更新并新增断言：
  - provider 上传新作品图路径以 `.webp` 结尾、`workPhotoContentType === "image/webp"`，Storage contentType 与文件头为 WebP；旧替换/删除/并发清理继续通过。
  - booking 上传工作对象照片路径 `.webp`、`photoContentType === "image/webp"`、私有接口返回 `image/webp`；非法/超限/锁冲突清理继续通过。
  - review 成果照和前照副本均为 `.webp`、`image/webp`；公开/私有路由、gating、EXIF 去除、before-only 不入公开、旧多图测试继续通过。
  - 新增大输入（例如接近 5 MiB 的复杂图）在 provider 或 booking 上传后实际 Storage 对象大小 ≤1 MiB（可用 sharp 生成噪声图，避免测试过慢可放在单元层为主、集成用一个噪声图）。
- E2E：原有上传仍成功；断言新存储路径 `.webp`/类型 `image/webp`（而非 png）；页面预览/Before-After 图片 `naturalWidth>0` 不回归；移动端不溢出。
- 运行 typecheck、lint、unit、Emulator integration、build、E2E；fresh-context 审查后合并 main、推送触发 App Hosting rollout，线上 smoke 验证登录/页面/API 仍 200；不主动修改现有生产数据。

## 审查修正：显式解码像素预算与单次解码

代码审查发现：≤5 MiB 高度可压缩的空色 PNG/WebP 可能拥有数亿像素，即使文件很小也会让 sharp 解码出巨大内存栅格；仅靠 sharp 默认像素上限（约 2.68 亿）加上写入 512 MiB 实例的并发请求仍可能造成内存压力。另，首版循环每次质量尝试都重新从原文件解码，并可能在原图长边小于 2048 时重复执行无缩放尝试。

实现修正：

- 新增 `MAX_INPUT_PIXELS = 40_000_000`，传给 sharp 的 `limitInputPixels` 并启用 `sequentialRead: true`。超过 4000 万像素的输入在解码阶段被拒绝为 `INVALID_IMAGE`（带原 field），不会编码或写入 Storage。
- 界面提示与 README 明确原始文件要求：≤5 MB 且不超过 4000 万像素。
- sharp 只从原始上传文件解码/自动旋转/缩放到最长边 2048 一次，得到内存 raw 图像；同一尺寸的质量档和后续缩小尺寸都复用该 raw 数据，不再反复解码原始压缩文件。
- 尺寸回退从实际解码后的最长边开始（不放大、不重复无意义的 2048/1536 尝试），每次取 `max(64, floor(current * 0.75))` 直到输出 ≤1 MiB。
- 新增回归：1280×960 高噪声 RGBA PNG（约 4.9 MB）必须走尺寸回退并输出 ≤1 MiB WebP（保留 alpha）；8000×6000 纯色 PNG（文件很小但 4800 万像素）必须以 `INVALID_IMAGE` 拒绝。
