import React from "react";
import { useSelector } from "react-redux";
import { Navigate } from "react-router";
import BrandLogo from "../../../shared/BrandLogo";

const Protected = ({ children }) => {
  const user = useSelector((state) => state.auth.user);
  const initializing = useSelector((state) => state.auth.initializing);

  if (initializing) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#07090f] text-zinc-300">
        <BrandLogo size="lg" />
        <div className="h-1.5 w-32 overflow-hidden rounded-full bg-zinc-800">
          <div className="h-full w-1/2 animate-pulse rounded-full bg-[#31b8c6]" />
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return children;
};

export default Protected;
