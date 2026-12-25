"use client";

import * as React from "react";

// Las cuentas de solo lectura (Seguridad) no ven los controles que cambian algo.
// Es solo presentación: quien lo impide son las Server Actions.
const CanWriteContext = React.createContext(false);

export const CanWriteProvider = CanWriteContext.Provider;

export function useCanWrite() {
  return React.useContext(CanWriteContext);
}

export function WriteOnly({ children }: { children: React.ReactNode }) {
  return useCanWrite() ? children : null;
}
