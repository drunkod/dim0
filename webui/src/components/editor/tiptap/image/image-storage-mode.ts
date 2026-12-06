import { createContext } from "react"

/** Host-owned storage mode, never inferred from an image's untrusted src. */
export type ImageStorageMode = "local" | "jazz" | "legacy"
export const ImageStorageModeContext = createContext<ImageStorageMode>("legacy")
