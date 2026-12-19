import React from "react";

export interface ManagedServicesIconProps {
  className?: string;
  size?: number;
}

export const ManagedServicesIcon: React.FC<ManagedServicesIconProps> = ({
  className = "w-4 h-4",
  size
}) => {
  const style = size ? { width: size, height: size } : undefined;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`inline-block shrink-0 ${className}`}
      style={style}
    >
      {/* Cloud outline */}
      <path
        d="M46 24C44.8 15.6 37.6 9 29 9C19.6 9 12 16.6 12 26C12 26.7 12 27.3 12.1 28C6.9 29.5 3 34.3 3 40C3 46.6 8.4 52 15 52H24"
        stroke="#94a3b8"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M51 32C56.5 33.2 60.5 38.1 60.5 44C60.5 50.6 55.1 56 48.5 56H46"
        stroke="#94a3b8"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Main Gear (Blue) */}
      <g transform="translate(24, 32)">
        <circle cx="10" cy="10" r="5" fill="#0284c7" />
        <path
          d="M10 2V4M10 16V18M2 10H4M16 10H18M4.3 4.3L5.7 5.7M14.3 14.3L15.7 15.7M4.3 15.7L5.7 14.3M14.3 5.7L15.7 4.3"
          stroke="#0284c7"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>

      {/* Secondary Gear (Cyan/Sky) */}
      <g transform="translate(37, 24)">
        <circle cx="8" cy="8" r="3.5" fill="#38bdf8" />
        <path
          d="M8 1.5V3M8 13V14.5M1.5 8H3M13 8H14.5M3.4 3.4L4.5 4.5M11.5 11.5L12.6 12.6M3.4 12.6L4.5 11.5M11.5 4.5L12.6 3.4"
          stroke="#38bdf8"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
};
