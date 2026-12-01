import { authedRequest, request } from "../http"
import type {
  AuthResponse,
  ChangePasswordInput,
  ConfirmResetInput,
  ConfirmResetResponse,
  LoginInput,
  ResetPasswordInput,
  ResetPasswordResponse,
} from "../types/auth"

export const authApi = {
  login: async (data: LoginInput): Promise<AuthResponse> => {
    return request<AuthResponse>("/v1/auth/login", {
      method: "POST",
      body: data,
    })
  },

  logout: async (): Promise<void> => {
    await authedRequest("/v1/auth/logout", { method: "POST" })
  },

  /** Emails a 6-digit reset code (valid 5 minutes, dead after 3 wrong tries). */
  resetPassword: async (
    data: ResetPasswordInput,
  ): Promise<ResetPasswordResponse> => {
    return request<ResetPasswordResponse>("/v1/auth/reset-password", {
      method: "POST",
      body: data,
    })
  },

  /** 400 `Invalid OTP` / `Too many attempts` on a bad code. */
  confirmReset: async (
    data: ConfirmResetInput,
  ): Promise<ConfirmResetResponse> => {
    return request<ConfirmResetResponse>("/v1/auth/confirm-reset", {
      method: "POST",
      body: data,
    })
  },

  changePassword: async (data: ChangePasswordInput): Promise<void> => {
    await authedRequest("/v1/auth/change-password", {
      method: "POST",
      body: data,
    })
  },
}
