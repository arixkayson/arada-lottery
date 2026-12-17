import { Suspense } from "react";
import LotteryPicker from "./lottery-picker";

export default function LotteryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
          <p className="rounded-2xl bg-white p-6 text-center text-sm text-gray-500 shadow-sm">
            Loading lottery...
          </p>
        </main>
      }
    >
      {params.then(({ id }) => (
        <LotteryPicker lotteryId={id} />
      ))}
    </Suspense>
  );
}
