import { createSlice } from "@reduxjs/toolkit";

const authSlice = createSlice({
  name: "auth",
  initialState: {
    user: null,
    initializing: true,
    loading: false,
    error: null,
    errorCode: null,
  },
  reducers: {
    setUser: (state, action) => {
      state.user = action.payload;
    },
    setInitializing: (state, action) => {
      state.initializing = action.payload;
    },
    setLoading: (state, action) => {
      state.loading = action.payload;
    },
    setError: (state, action) => {
      if (action.payload && typeof action.payload === "object") {
        state.error = action.payload.message || null;
        state.errorCode = action.payload.code || null;
      } else {
        state.error = action.payload;
        state.errorCode = null;
      }
    },
    clearAuthError: (state) => {
      state.error = null;
      state.errorCode = null;
    },
  },
});

export const { setUser, setInitializing, setLoading, setError, clearAuthError } =
  authSlice.actions;
export default authSlice.reducer;
