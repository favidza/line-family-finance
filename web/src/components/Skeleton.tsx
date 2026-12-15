import type { CSSProperties, JSX } from "react";

export function Skeleton({
  height,
  radius,
  marginTop,
  marginBottom,
}: {
  height: number | string;
  radius?: number;
  marginTop?: number;
  marginBottom?: number;
}): JSX.Element {
  const style: CSSProperties = {
    height,
    borderRadius: radius,
    marginTop,
    marginBottom,
  };
  return <div className="skeleton" style={style} />;
}

export function SkeletonList({ count = 3 }: { count?: number }): JSX.Element {
  return (
    <>
      {Array.from({ length: count }).map((_, index) => (
        <Skeleton key={index} height={68} marginBottom={10} />
      ))}
    </>
  );
}
