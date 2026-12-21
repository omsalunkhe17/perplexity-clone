import { useCallback } from "react";
import { useDispatch } from "react-redux";
import {
  register,
  login,
  logout,
  resendVerification,
  getMe,
} from "../service/auth.api";
import { setUser, setLoading, setError, clearAuthError } from "../auth.slice";
import { resetChatState } from "../../chat/chat.slice";

export function useAuth() {
  const dispatch = useDispatch();

  const handleRegister = useCallback(
    async ({ email, username, password }) => {
      try {
        dispatch(setLoading(true));
        dispatch(clearAuthError());
        const data = await register({ email, username, password });
        return {
          success: true,
          message:
            data?.message ||
            "Registration successful! Please check your email to verify your account.",
        };
      } catch (error) {
        const errorMsg =
          error.response?.data?.message ||
          error.response?.data?.errors?.[0]?.msg ||
          "Registration failed";
        dispatch(setError({ message: errorMsg, code: error.response?.data?.code || null }));
        return { success: false, error: errorMsg };
      } finally {
        dispatch(setLoading(false));
      }
    },
    [dispatch],
  );

  const handleLogin = useCallback(
    async ({ email, password }) => {
      try {
        dispatch(setLoading(true));
        dispatch(clearAuthError());
        const data = await login({ email, password });
        dispatch(setUser(data.user));
        return { success: true, user: data.user };
      } catch (err) {
        const errorMsg =
          err.response?.data?.message ||
          err.response?.data?.errors?.[0]?.msg ||
          "Login failed";
        const code = err.response?.data?.code || null;
        dispatch(setError({ message: errorMsg, code }));
        return { success: false, error: errorMsg, code };
      } finally {
        dispatch(setLoading(false));
      }
    },
    [dispatch],
  );

  const handleLogout = useCallback(async () => {
    try {
      await logout();
    } catch {
      // Clear local session state even if network logout fails.
    } finally {
      dispatch(setUser(null));
      dispatch(clearAuthError());
      dispatch(resetChatState());
    }
  }, [dispatch]);

  const handleResendVerification = useCallback(async (email) => {
    try {
      const data = await resendVerification({ email });
      return {
        success: true,
        message:
          data?.message ||
          "If an unverified account exists for that email, a verification link has been sent.",
      };
    } catch (err) {
      return {
        success: false,
        error:
          err.response?.data?.message ||
          "Unable to resend verification email right now.",
      };
    }
  }, []);

  const handleGetMe = useCallback(async () => {
    try {
      dispatch(setLoading(true));
      const data = await getMe();
      dispatch(setUser(data.user));
      dispatch(clearAuthError());
      return { success: true, user: data.user };
    } catch (err) {
      dispatch(setUser(null));
      if (err.response?.status !== 401) {
        const errorMsg =
          err.response?.data?.message || "Failed to fetch user data";
        dispatch(setError(errorMsg));
      } else {
        dispatch(clearAuthError());
      }
      return { success: false };
    } finally {
      dispatch(setLoading(false));
    }
  }, [dispatch]);

  return {
    handleRegister,
    handleLogin,
    handleLogout,
    handleResendVerification,
    handleGetMe,
    clearError: useCallback(() => dispatch(clearAuthError()), [dispatch]),
  };
}
