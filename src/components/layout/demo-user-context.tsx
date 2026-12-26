"use client";

import React, { createContext, useContext, useState } from "react";

export interface DemoUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface DemoUserContextValue {
  users: DemoUser[];
  activeUser: DemoUser;
  setActiveUserId: (id: string) => void;
}

const DemoUserContext = createContext<DemoUserContextValue | null>(null);

const STORAGE_KEY = "aria_demo_active_user_id";

export function DemoUserProvider({
  users,
  children,
}: {
  users: DemoUser[];
  children: React.ReactNode;
}) {
  const [selectedId, setSelectedId] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved && users.some((u) => u.id === saved)) {
        return saved;
      }
    }
    return users[0]?.id ?? "";
  });

  const activeUser = users.find((u) => u.id === selectedId) ?? users[0]!;

  const setActiveUserId = (id: string) => {
    setSelectedId(id);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, id);
    }
  };

  return (
    <DemoUserContext.Provider value={{ users, activeUser, setActiveUserId }}>
      {children}
    </DemoUserContext.Provider>
  );
}

export function useDemoUser(): DemoUserContextValue {
  const ctx = useContext(DemoUserContext);
  if (!ctx) {
    throw new Error("useDemoUser debe usarse dentro de DemoUserProvider.");
  }
  return ctx;
}
