import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/frontend/components/auth/forgot-password-form";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
