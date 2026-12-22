import React, { lazy, Suspense } from "react";
import { useSelector } from "react-redux";
import Home from "../features/auth/pages/Home";
import BrandLogo from "../shared/BrandLogo";

const Dashboard = lazy(() => import("../features/chat/pages/Dashboard"));

const LoadingScreen = () => (
  <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#07090f] text-zinc-300">
    <BrandLogo size="lg" />
    <div className="h-1.5 w-32 overflow-hidden rounded-full bg-zinc-800">
      <div className="h-full w-1/2 animate-pulse rounded-full bg-[#31b8c6]" />
    </div>
  </div>
);

const RootRoute = () => {
  const user = useSelector((state) => state.auth.user);
  const initializing = useSelector((state) => state.auth.initializing);

  if (initializing) {
    return <Home />;
  }

  if (user) {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <Dashboard />
      </Suspense>
    );
  }

  return <Home />;
};

export default RootRoute;
