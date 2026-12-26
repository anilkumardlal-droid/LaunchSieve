import type { Page } from "playwright-core";
import type { Finding } from "./engine.js";
// Detached copies only. Never type into, click, or submit the live form.
export async function checkForms(
  page: Page,
  add: (
    level: Finding["level"],
    group: string,
    title: string,
    fix: string,
  ) => void,
) {
  const summaries = await page.evaluate(() =>
    Array.from(document.forms)
      .slice(0, 12)
      .map((form) => {
        const password = form.querySelectorAll("input[type=password]");
        const kind =
          password.length > 1 ||
          form.querySelector("[autocomplete=new-password]")
            ? "Registration"
            : password.length
              ? "Login"
              : form.querySelector("textarea")
                ? "Contact"
                : "Other";
        const email = form.querySelector<HTMLInputElement>("input[type=email]");
        const clone = email?.cloneNode() as HTMLInputElement | undefined;
        if (clone) clone.value = "invalid-email";
        const emptyPassword = password[0]?.cloneNode() as
          HTMLInputElement | undefined;
        if (emptyPassword) emptyPassword.value = "";
        return {
          kind,
          invalidEmail: !!clone?.validity.typeMismatch,
          hasEmail: !!clone,
          passwordOptional:
            !!emptyPassword && !emptyPassword.validity.valueMissing,
          getPassword: !!password.length && form.method === "get",
          bypass: form.noValidate,
          required: form.querySelectorAll("[required]").length,
        };
      }),
  );
  summaries.forEach((s, i) => {
    const label = s.kind + " form " + (i + 1);
    if (s.getPassword)
      add(
        "Error",
        "Forms",
        label + " uses GET",
        "Use POST over TLS for credentials.",
      );
    if (s.passwordOptional)
      add(
        "Warning",
        "Forms",
        label + " permits an empty password",
        "Check required fields and server validation.",
      );
    if (s.bypass || !s.required || (s.hasEmail && !s.invalidEmail))
      add(
        "Warning",
        "Forms",
        label + " needs validation review",
        "Verify custom validation and server handling in an isolated test.",
      );
    add(
      "Info",
      "Forms",
      label + " · " + s.required + " required fields",
      "Detached controls only. No submission or backend verification.",
    );
  });
}
