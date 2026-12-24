"use client";

import {
  GoogleAuthProvider,
  OAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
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
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
  signInWithGoogle: () => Promise<void>;
  signInWithApple: () => Promise<void>;
  signInWithDevEmail: (email: string, password: string) => Promise<void>;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const { locale } = useI18n();

  useEffect(() => {
    const auth = getFirebaseAuth();
    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setLoading(false);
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
  }, [locale]);

  const getIdToken = useCallback(async (forceRefresh = false) => {
    const current = getFirebaseAuth().currentUser;
    if (!current) throw new Error("Not signed in");
    return current.getIdToken(forceRefresh);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(getFirebaseAuth(), new GoogleAuthProvider());
  }, []);

  const signInWithApple = useCallback(async () => {
    const provider = new OAuthProvider("apple.com");
    provider.addScope("email");
    provider.addScope("name");
    await signInWithPopup(getFirebaseAuth(), provider);
  }, []);

  const signInWithDevEmail = useCallback(
    async (email: string, password: string) => {
      await signInWithEmailAndPassword(getFirebaseAuth(), email, password);
    },
    [],
  );

  const signOutUser = useCallback(async () => {
    await signOut(getFirebaseAuth());
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      getIdToken,
      signInWithGoogle,
      signInWithApple,
      signInWithDevEmail,
      signOutUser,
    }),
    [
      user,
      loading,
      getIdToken,
      signInWithGoogle,
      signInWithApple,
      signInWithDevEmail,
      signOutUser,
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
