import React from "react";

const BrandLogo = ({ size = "md", showText = true }) => {
  const iconSize = size === "sm" ? "h-6 w-6" : size === "lg" ? "h-9 w-9" : "h-7 w-7";
  const textSize = size === "sm" ? "text-lg" : size === "lg" ? "text-2xl" : "text-xl";

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        viewBox="0 0 32 32"
        className={`${iconSize} shrink-0 text-[#31b8c6]`}
        fill="none"
        aria-hidden="true"
      >
        <circle cx="14.5" cy="14.5" r="8.5" stroke="currentColor" strokeWidth="2.4" />
        <path
          d="M21 21L27 27"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M14.5 10.5L15.6 13.4L18.5 14.5L15.6 15.6L14.5 18.5L13.4 15.6L10.5 14.5L13.4 13.4L14.5 10.5Z"
          fill="currentColor"
        />
      </svg>
      {showText && (
        <span className={`${textSize} font-semibold tracking-tight text-white`}>
          Query<span className="text-[#31b8c6]">Lens</span>
        </span>
      )}
    </span>
  );
};

export default BrandLogo;
