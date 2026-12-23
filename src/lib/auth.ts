import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { admin } from "better-auth/plugins";
import { prisma } from "@/lib/prisma";
import { sendAuthVerificationEmail } from "@/lib/email-service";
import {
  ac,
  clientRole,
  staffRole,
  projectManagerRole,
  superAdminRole,
} from "@/lib/permissions";


import { resolveWorkspaceAuthOrigins } from "@/lib/auth-origins";
import { isIsolatedPreview, previewAuthSecret, resolveDatabaseUrl } from "@/lib/database-target";

const { baseURL, trustedOrigins } = resolveWorkspaceAuthOrigins({
  BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
  BETTER_AUTH_TRUSTED_ORIGINS: process.env.BETTER_AUTH_TRUSTED_ORIGINS,
  VERCEL_URL: process.env.VERCEL_URL,
  VERCEL_ENV: process.env.VERCEL_ENV,
  SMART_RELEASE_STAGE: process.env.SMART_RELEASE_STAGE,
  SMART_STAGING_ORIGIN: process.env.SMART_STAGING_ORIGIN,
});

const hasGoogleOAuth =
  !isIsolatedPreview() && Boolean(process.env.GOOGLE_CLIENT_ID) &&
  Boolean(process.env.GOOGLE_CLIENT_SECRET);

async function sendVerificationEmail({
  user,
  url,
}: {
  user: { email: string };
  url: string;
}) {
  const result = await sendAuthVerificationEmail({to:user.email, verificationUrl:url});
  if (!result.sent) throw new Error("Verification email transport is unavailable");
}

export const auth = betterAuth({
  baseURL,
  trustedOrigins,
  ...(isIsolatedPreview() ? { secret: previewAuthSecret() } : {}),
  database: prismaAdapter(prisma, {
    provider: resolveDatabaseUrl().startsWith("file:")
      ? "sqlite"
      : "postgresql",
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification:
      process.env.AUTH_REQUIRE_EMAIL_VERIFICATION === "true",
  },
  socialProviders: hasGoogleOAuth
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID!,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
        },
      }
    : {},
  emailVerification: {
    sendOnSignUp:
      process.env.AUTH_REQUIRE_EMAIL_VERIFICATION === "true",
    sendVerificationEmail,
  },
  user: {
    additionalFields: {
      role: { type: "string", required: false, defaultValue: "CLIENT", input: false },
      phone: { type: "string", required: false },
      company: { type: "string", required: false },
      specialty: { type: "string", required: false },
    },
  },
  plugins: [
    admin({
      defaultRole: "CLIENT",
      adminRoles: ["SUPER_ADMIN"],
      ac,
      roles: {
        CLIENT: clientRole,
        STAFF: staffRole,
        PROJECT_MANAGER: projectManagerRole,
        SUPER_ADMIN: superAdminRole,
      },
    }),
  ],
});
