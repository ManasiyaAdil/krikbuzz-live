export function BrandMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="11" fill="#111827" stroke="#B9F227" strokeOpacity="0.45" strokeWidth="1.5" />
      <path d="M12 29L20.5 11H26L17.5 29H12Z" fill="#B9F227" />
      <circle cx="28" cy="24.5" r="5" fill="#38BDF8" />
      <path d="M24.8 21.3L31.2 27.7" stroke="#080D18" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
