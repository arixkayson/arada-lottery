type TrophyIconProps = {
  className?: string;
};

export default function TrophyIcon({ className }: TrophyIconProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M8 21h8m-4-4v4m-5-18h10v5a5 5 0 0 1-10 0V3Zm10 2h4v2a4 4 0 0 1-4 4m-10-6H3v2a4 4 0 0 0 4 4"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
      <path
        d="M9 3h6v5a3 3 0 0 1-6 0V3Z"
        fill="currentColor"
        fillOpacity=".18"
      />
    </svg>
  );
}
