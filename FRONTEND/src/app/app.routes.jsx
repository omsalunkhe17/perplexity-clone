import React, { lazy, Suspense } from "react";
import { createBrowserRouter, Navigate } from "react-router";
import Protected from "../features/auth/components/Protected";
import RootRoute from "./RootRoute";
import BrandLogo from "../shared/BrandLogo";

const Login = lazy(() => import("../features/auth/pages/Login"));
const Register = lazy(() => import("../features/auth/pages/Register"));
const VerifyEmail = lazy(() => import("../features/auth/pages/VerifyEmail"));
const PrivacyPolicy = lazy(() => import("../features/legal/pages/PrivacyPolicy"));
const TermsOfService = lazy(() => import("../features/legal/pages/TermsOfService"));

const withSuspense = (element) => (
  <Suspense
    fallback={
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#07090f] text-zinc-300">
        <BrandLogo size="lg" />
        <div className="h-1.5 w-32 overflow-hidden rounded-full bg-zinc-800">
          <div className="h-full w-1/2 animate-pulse rounded-full bg-[#31b8c6]" />
        </div>
      </div>
    }
  >
    {element}
  </Suspense>
);

export const router = createBrowserRouter([
  {
    path: "/",
    element: <RootRoute />,
  },
  {
    path: "/login",
    element: withSuspense(<Login />),
  },
  {
    path: "/register",
    element: withSuspense(<Register />),
  },
  {
    path: "/verify-email",
    element: withSuspense(<VerifyEmail />),
  },
  {
    path: "/privacy-policy",
    element: withSuspense(<PrivacyPolicy />),
  },
  {
    path: "/terms",
    element: withSuspense(<TermsOfService />),
  },
  {
    path: "/dashboard",
    element: (
      <Protected>
        <Navigate to="/" replace />
      </Protected>
    ),
  },
  {
    path: "*",
    element: <Navigate to="/" replace />,
  },
]);
