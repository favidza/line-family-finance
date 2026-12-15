import type { JSX } from "react";
import { initials } from "../lib/format";

export function Avatar({
  name,
  picture,
  size = 38,
}: {
  name: string;
  picture?: string | null;
  size?: number;
}): JSX.Element {
  if (picture) {
    return (
      <img
        className="avatar"
        src={picture}
        alt=""
        style={{ width: `${size}px`, height: `${size}px` }}
      />
    );
  }
  return (
    <div className="avatar" style={{ width: `${size}px`, height: `${size}px` }}>
      {initials(name)}
    </div>
  );
}
