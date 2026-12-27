"use client";

import {
  createUserWithEmailAndPassword,
  deleteUser,
  FacebookAuthProvider,
  GoogleAuthProvider,
  OAuthProvider,
  onAuthStateChanged,
  signInAnonymously as firebaseSignInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { apiRequest } from "@/lib/client/api";
import { getFirebaseAuth } from "@/lib/client/firebase";
import { useI18n } from "@/components/i18n-provider";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  isProvider: boolean;
  authRevision: number;
  refreshProviderStatus: () => Promise<boolean>;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
  signInWithGoogle: () => Promise<void>;
  signInWithFacebook: () => Promise<void>;
  signInWithApple: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string) => Promise<void>;
  signInAnonymously: () => Promise<void>;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isProvider, setIsProvider] = useState(false);
  const [authRevision, setAuthRevision] = useState(0);
  const { locale } = useI18n();

  const refreshProviderStatus = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) {
      setIsProvider(false);
      return false;
    }
    try {
      const token = await current.getIdToken();
      const me = await apiRequest<{ isProvider: boolean }>("/api/me", { token });
      setIsProvider(Boolean(me.isProvider));
      return Boolean(me.isProvider);
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    const auth = getFirebaseAuth();
    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setLoading(false);
      if (!nextUser) setIsProvider(false);
      void refreshProviderStatus();
      if (nextUser) {
        void nextUser
          .getIdToken()
          .then((token) =>
            apiRequest("/api/me", {
              method: "PATCH",
              token,
              body: { locale },
            }),
          )
          .catch(() => undefined);
      }
    });
  }, [locale, refreshProviderStatus]);

  const getIdToken = useCallback(async (forceRefresh = false) => {
    const current = getFirebaseAuth().currentUser;
    if (!current) throw new Error("Not signed in");
    return current.getIdToken(forceRefresh);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(getFirebaseAuth(), new GoogleAuthProvider());
  }, []);

  const signInWithFacebook = useCallback(async () => {
    const provider = new FacebookAuthProvider();
    provider.addScope("email");
    await signInWithPopup(getFirebaseAuth(), provider);
  }, []);

  const signInWithApple = useCallback(async () => {
    const provider = new OAuthProvider("apple.com");
    provider.addScope("email");
    provider.addScope("name");
    await signInWithPopup(getFirebaseAuth(), provider);
  }, []);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      await signInWithEmailAndPassword(getFirebaseAuth(), email, password);
    },
    [],
  );

  const signUpWithEmail = useCallback(
    async (email: string, password: string) => {
      const credential = await createUserWithEmailAndPassword(
        getFirebaseAuth(),
        email,
        password,
      );
      const displayName = email.split("@")[0]?.trim() || "Neighbour";
      try {
        await updateProfile(credential.user, { displayName });
        setUser(getFirebaseAuth().currentUser);
        setAuthRevision((revision) => revision + 1);
      } catch (error) {
        try {
          await deleteUser(credential.user);
        } catch {
          await signOut(getFirebaseAuth()).catch(() => undefined);
        }
        setUser(getFirebaseAuth().currentUser);
        setAuthRevision((revision) => revision + 1);
        throw error;
      }
    },
    [],
  );

  const signInAnonymously = useCallback(async () => {
    await firebaseSignInAnonymously(getFirebaseAuth());
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(getFirebaseAuth());
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      isProvider,
      refreshProviderStatus,
      getIdToken,
      signInWithGoogle,
      signInWithFacebook,
      signInWithApple,
      signInWithEmail,
      signUpWithEmail,
      signInAnonymously,
      signOutUser,
      authRevision,
    }),
    [
      user,
      loading,
      isProvider,
      refreshProviderStatus,
      getIdToken,
      signInWithGoogle,
      signInWithFacebook,
      signInWithApple,
      signInWithEmail,
      signUpWithEmail,
      signInAnonymously,
      signOutUser,
      authRevision,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return context;
}
