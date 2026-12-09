import { redirect } from "next/navigation";

export default function LegacyMathCheckerRedirect() {
  redirect("/cortex-verify");
}
