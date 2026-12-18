type TicketStubDividerProps = {
  variant?: "hero" | "light";
  notchColorClass?: string;
};

export default function TicketStubDivider({
  variant = "light",
  notchColorClass = "bg-[#EBF1EE]",
}: TicketStubDividerProps) {
  const lineClass =
    variant === "hero" ? "border-white/25" : "border-[#064E3B]/15";

  return (
    <div
      aria-hidden="true"
      className="relative -mx-5 my-5 flex items-center sm:-mx-6"
    >
      <span
        className={`pointer-events-none absolute -left-3 size-6 rounded-full ${notchColorClass}`}
      />
      <div className={`mx-5 w-full border-t-2 border-dashed ${lineClass} sm:mx-6`} />
      <span
        className={`pointer-events-none absolute -right-3 size-6 rounded-full ${notchColorClass}`}
      />
    </div>
  );
}
