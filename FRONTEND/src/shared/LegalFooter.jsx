import React from "react";
import { Link } from "react-router";

const LegalFooter = ({ className = "" }) => {
  return (
    <footer
      className={`flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-zinc-500 ${className}`}
    >
      <Link
        to="/privacy-policy"
        className="transition hover:text-zinc-300 hover:underline underline-offset-2"
      >
        Privacy Policy
      </Link>
      <span aria-hidden="true" className="text-zinc-700">
        ·
      </span>
      <Link
        to="/terms"
        className="transition hover:text-zinc-300 hover:underline underline-offset-2"
      >
        Terms of Service
      </Link>
      <span aria-hidden="true" className="text-zinc-700">
        ·
      </span>
      <a
        href="mailto:omsalunkhe1441@gmail.com"
        className="transition hover:text-zinc-300 hover:underline underline-offset-2"
      >
        Contact
      </a>
    </footer>
  );
};

export default LegalFooter;
