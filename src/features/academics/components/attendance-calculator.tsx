"use client";

import { useState } from "react";
import { type Attendance, attendance, type AttendanceField, DEFAULT_TARGET, readAttendanceForm } from "@/lib/academics/attendance";
import { FormField } from "@/ui/form-field";
import { Input } from "@/ui/input";

const FIELDS: { name: AttendanceField; label: string; placeholder: string }[] = [
  { name: "held", label: "Classes held", placeholder: "40" },
  { name: "attended", label: "Classes attended", placeholder: "28" },
  { name: "target", label: "Target in %", placeholder: String(DEFAULT_TARGET) },
];

const classes = (count: number): string => (count === 1 ? "1 class" : `${count} classes`);

/** The answer as a headline and one sentence. */
function answer(result: Attendance, target: number): { headline: string; detail: string } {
  const now = `You are at ${result.percent}%.`;
  if (result.kind === "impossible") {
    return { headline: "100% is out of reach", detail: `${now} You have missed a class, so it can come close to 100% but never reach it.` };
  }
  if (result.kind === "attend") {
    return {
      headline: result.classes === 1 ? "Go to the next class" : `Go to the next ${classes(result.classes)}`,
      detail: `${now} After ${result.classes === 1 ? "it" : "all of them, without a miss,"} you are at ${result.percentAfter}%.`,
    };
  }
  if (result.classes === 0) {
    return { headline: "Do not skip the next class", detail: `${now} One miss takes you under ${target}%.` };
  }
  return {
    headline: `You can skip ${classes(result.classes)}`,
    detail: `${now} After that you are at ${result.percentAfter}%, and one more miss takes you under ${target}%.`,
  };
}

/** Works out the answer while you type. Nothing leaves the phone, so it also works without a connection. */
export function AttendanceCalculator() {
  const [text, setText] = useState<Record<AttendanceField, string>>({ held: "", attended: "", target: String(DEFAULT_TARGET) });
  const form = readAttendanceForm(text);
  const result = form.ok ? answer(attendance(form.numbers), form.numbers.target) : null;
  const errors = form.ok ? {} : form.errors;
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-surface">
      <div className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-3 sm:p-6">
        {FIELDS.map(({ name, label, placeholder }) => (
          <FormField key={name} label={label} error={errors[name]} className={name === "target" ? "max-sm:col-span-2" : undefined}>
            <Input
              name={name}
              value={text[name]}
              onChange={(event) => setText({ ...text, [name]: event.target.value })}
              placeholder={placeholder}
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              className="h-13 text-xl font-semibold tabular-nums"
            />
          </FormField>
        ))}
      </div>
      <output aria-live="polite" className="flex min-h-40 flex-col justify-center gap-2 border-t border-border bg-brand-subtle p-4 sm:p-6">
        <span className="sticker-caption text-(length:--text-section) leading-none text-balance text-fg">
          {result?.headline ?? "Type your two numbers"}
        </span>
        <span className="text-pretty text-fg">{result?.detail ?? "The answer appears here at once."}</span>
      </output>
    </div>
  );
}
