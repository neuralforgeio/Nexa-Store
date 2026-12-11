import { cn } from "@/lib/utils";

/**
 * Logo resmi Nexa Store — demo-v2: lencana heksagon dengan "N" (mockup).
 * Digambar inline-SVG agar tajam di semua ukuran dan tidak bergantung
 * berkas ikon. Digunakan di header, footer, login, widget obrolan, dll.
 */
export function BrandMark({
  className,
  size = 28,
}: {
  className?: string;
  size?: number;
}) {
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      role="img"
      aria-label="Logo Nexa Store"
      className={cn("shrink-0 select-none", className)}
    >
      {/* Hexagon badge */}
      <path
        d="M24 2.5 42.4 13v22L24 45.5 5.6 35V13L24 2.5Z"
        fill="#12161f"
        stroke="#f5b301"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      {/* Stylized N */}
      <path
        d="M16.5 33V15l15 18V15"
        fill="none"
        stroke="#f5b301"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
