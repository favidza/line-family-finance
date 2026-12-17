import { useCallback, useEffect, useRef, useState } from "react";
import type { JSX } from "react";
import { Chip } from "../components/Chip";
import { Field } from "../components/Field";
import { callRaw } from "../lib/api";
import { getProfile, initLiff } from "../lib/liff";
import { replace } from "../lib/navigation";
import type { ApiActions } from "../lib/types";

type RegisterResult = ApiActions["auth.register"]["result"];

/** LIFF profile plus the `{ name, picture }` shape the bootstrap envelope returns. */
interface OnboardingProfile {
  displayName?: string;
  pictureUrl?: string;
  name?: string;
  picture?: string;
}

type Phase =
  | { kind: "loading" }
  | { kind: "redirect" }
  | { kind: "fatal"; message: string }
  | { kind: "form"; profile: OnboardingProfile | null }
  | { kind: "success"; memberName: string; familyName: string };

const FOCUS_DELAY_MS = 300;
const REDIRECT_DELAY_MS = 900;

function messageOf(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return fallback;
}

export function OnboardingPage(): JSX.Element {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;

    async function load(): Promise<void> {
      try {
        await initLiff();
      } catch (e) {
        if (!cancelled) {
          setPhase({ kind: "fatal", message: messageOf(e, "ไม่สามารถตรวจสอบบัญชีได้") });
        }
        return;
      }

      let res;
      try {
        res = await callRaw("bootstrap");
      } catch (e) {
        if (!cancelled) {
          setPhase({ kind: "fatal", message: messageOf(e, "ไม่สามารถตรวจสอบบัญชีได้") });
        }
        return;
      }

      if (cancelled) return;

      if (res?.ok) {
        setPhase({ kind: "redirect" });
        replace("index.html");
        return;
      }

      if (res?.code !== "NOT_REGISTERED") {
        setPhase({
          kind: "fatal",
          message: res?.message || "ไม่สามารถตรวจสอบบัญชีได้",
        });
        return;
      }

      const profile: OnboardingProfile | null = (await getProfile()) ?? res.profile ?? null;
      if (cancelled) return;

      setPhase({ kind: "form", profile });
      setName(profile?.displayName ?? profile?.name ?? "");
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, []);

  const formReady = phase.kind === "form";
  useEffect(() => {
    if (!formReady) return;
    const timer = window.setTimeout(() => codeRef.current?.focus(), FOCUS_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [formReady]);

  const success = phase.kind === "success";
  useEffect(() => {
    if (!success) return;
    const timer = window.setTimeout(() => replace("index.html"), REDIRECT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [success]);

  const submit = useCallback(async (): Promise<void> => {
    if (busy) return;
    const trimmedName = name.trim();
    const trimmedCode = code.trim();

    if (!trimmedCode) {
      setError("กรุณากรอกรหัสเชิญของครอบครัว");
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const res = await callRaw<RegisterResult>("auth.register", {
        name: trimmedName,
        code: trimmedCode,
      });

      if (!res?.ok) {
        setError(res?.message || "ผูกบัญชีไม่สำเร็จ");
        setBusy(false);
        return;
      }

      const member = res.data?.member;
      const family = res.data?.family;
      setPhase({
        kind: "success",
        memberName: member?.display_name || trimmedName,
        familyName: family?.name || "ครอบครัวของคุณ",
      });
    } catch (e) {
      setError(messageOf(e, "ผูกบัญชีไม่สำเร็จ"));
      setBusy(false);
    }
  }, [busy, name, code]);

  if (phase.kind === "redirect") {
    return <></>;
  }

  if (phase.kind === "loading") {
    return (
      <div style={{ width: "100%" }}>
        <div className="skeleton" style={{ height: 300, borderRadius: 24 }} />
      </div>
    );
  }

  if (phase.kind === "fatal") {
    return (
      <div style={{ width: "100%" }}>
        <div className="center" style={{ paddingTop: "8vh" }}>
          <div style={{ fontSize: 46 }}>⚠️</div>
          <h1 style={{ fontSize: 22, margin: "10px 0 6px" }}>เปิดแอปไม่สำเร็จ</h1>
          <p className="sub">{phase.message}</p>
          <div className="card">
            <div className="notice info" style={{ textAlign: "left" }}>
              ตรวจสอบว่าได้ตั้งค่า <b>LIFF_ID</b> และ <b>API_URL</b> ใน <b>js/config.js</b> แล้ว
              และเปิดแอปผ่านลิงก์ LIFF ของ LINE
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (phase.kind === "success") {
    return (
      <div style={{ width: "100%" }}>
        <div className="center" style={{ paddingTop: "10vh" }}>
          <div style={{ fontSize: 52 }}>🎉</div>
          <h1 style={{ fontSize: 24, margin: "12px 0 4px" }}>ยินดีต้อนรับ!</h1>
          <p className="sub">
            {phase.memberName}
            <br />
            {phase.familyName}
          </p>
          <div className="card">
            <div className="notice info">ผูกบัญชีสำเร็จ กำลังพาเข้าแอป...</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ width: "100%" }}>
      <div className="text-center" style={{ textAlign: "center" }}>
        <div className="logo">🏠</div>
        <h1>สมุดบัญชีครอบครัว</h1>
        <p className="sub">
          จดรายรับ–รายจ่าย และหนี้สองฝั่ง
          <br />
          ในที่เดียว สำหรับคนในครอบครัว
        </p>
      </div>

      <div className="card">
        <div className="row-between mb">
          <div className="bold">ผูกบัญชีกับครอบครัว</div>
          <Chip tone="primary">ครั้งแรกครั้งเดียว</Chip>
        </div>

        <Field
          label="ชื่อที่ใช้แสดงในครอบครัว"
          htmlFor="obName"
          hint="ชื่อนี้ต้องไม่ซ้ำกับสมาชิกคนอื่น"
        >
          <input
            id="obName"
            maxLength={40}
            placeholder="เช่น นัท"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>

        <Field
          label="รหัสเชิญของครอบครัว"
          htmlFor="obCode"
          hint="ขอรหัสได้จากหัวหน้าครอบครัว (คนแรกที่ผูกบัญชี)"
        >
          <input
            id="obCode"
            ref={codeRef}
            maxLength={32}
            placeholder="เช่น FAMILY68"
            autoCapitalize="characters"
            style={{ textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 700 }}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void submit();
            }}
          />
        </Field>

        <div className="notice danger" id="obError" hidden={error === null}>
          {error ?? ""}
        </div>

        <button
          className="btn btn-primary btn-block mt"
          id="obSubmit"
          type="button"
          disabled={busy}
          onClick={() => void submit()}
        >
          {busy ? "กำลังผูกบัญชี..." : "ผูกบัญชีและเริ่มใช้งาน"}
        </button>
      </div>

      <details className="mt small muted" style={{ padding: "0 4px" }}>
        <summary style={{ cursor: "pointer" }}>ยังไม่มีรหัสเชิญ / เพิ่งติดตั้งครั้งแรก?</summary>
        <div className="card" style={{ marginTop: 10 }}>
          <ol style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
            <li>
              หัวหน้าครอบครัวรันสคริปต์ <b>scripts/setup-family.sql</b> ใน Supabase SQL Editor
            </li>
            <li>จดรหัสเชิญที่สคริปต์สร้างให้</li>
            <li>สมาชิกทุกคนกรอกรหัสเดียวกันนี้</li>
            <li>
              คนแรกที่ผูกบัญชีจะได้สิทธิ์ <b>หัวหน้าครอบครัว (admin)</b> โดยอัตโนมัติ
            </li>
          </ol>
        </div>
      </details>
    </div>
  );
}
