"use client";
import { createContext } from "react";

// Where a subproject list puts its tools: the band of the ProjectBlock it sits in (see SubList's toolsIn).
export const ToolSlot = createContext<HTMLElement | null>(null);
