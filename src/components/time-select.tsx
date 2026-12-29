"use client";

import { useI18n } from "@/components/i18n-provider";

const HOURS = Array.from({ length: 11 }, (_, index) => String(index + 8).padStart(2, "0"));
const MINUTES = ["00", "30"];

function splitTime(value: string): { hour: string; minute: string } {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return { hour: "08", minute: "00" };
  const hourNumber = Number(match[1]);
  const minuteNumber = Number(match[2]);
  if (hourNumber < 0 || hourNumber > 23 || minuteNumber < 0 || minuteNumber > 59) {
    return { hour: "08", minute: "00" };
  }
  return {
    hour: String(Math.min(18, Math.max(8, hourNumber))).padStart(2, "0"),
    minute: minuteNumber >= 30 ? "30" : "00",
  };
}

export function TimeSelect({
  id,
  label,
  value,
  onChange,
  invalid = false,
  describedBy,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  describedBy?: string;
}) {
  const { locale } = useI18n();
  const { hour, minute } = splitTime(value);
  const unit = locale === "zh" ? { hour: "小时", minute: "分钟" } : { hour: "hour", minute: "minute" };
  return (
    <div className="field">
      <span className="label">{label}</span>
      <div className="time-select-row">
        <select
          id={`${id}-hour`}
          className="select time-select"
          aria-label={`${label} ${unit.hour}`}
          value={hour}
          onChange={(event) => onChange(`${event.target.value}:${minute}`)}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? describedBy : undefined}
        >
          {HOURS.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
        <span aria-hidden="true">:</span>
        <select
          id={`${id}-minute`}
          className="select time-select"
          aria-label={`${label} ${unit.minute}`}
          value={minute}
          onChange={(event) => onChange(`${hour}:${event.target.value}`)}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? describedBy : undefined}
        >
          {MINUTES.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      </div>
    </div>
  );
}
