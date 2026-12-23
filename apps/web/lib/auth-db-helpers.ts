// lib/auth-db-helpers.ts
import { db } from '@/db';
import { users, securityQuestions, admins, type User, type SecurityQuestion, type Admin } from '@/db/schema';
import { eq, and, gt } from 'drizzle-orm';
import bcrypt from 'bcryptjs';
import { nextTokenVersion } from '@/lib/sessionTokenAccount';
import { nextWebSessionVersion } from '@/lib/webSessions';
import { personSpecialtyNames } from "@/lib/specialties/read";

/**
 * User Authentication Helpers
 */

export async function findUserByEmail(email: string): Promise<User | undefined> {
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return user;
}

export async function findUserById(id: string): Promise<User | undefined> {
  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return user;
}

export async function updateUserPassword(userId: string, hashedPassword: string): Promise<void> {
  await db
    .update(users)
    .set({
      password: hashedPassword,
      // A new password signs the account out of every phone and every
      // browser.
      tokenVersion: nextTokenVersion(),
      webSessionVersion: nextWebSessionVersion(),
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
}

/**
 * Password Reset - Verification Code Flow
 */

export async function setVerificationCode(
  email: string,
  code: string,
  expiryMinutes: number = 30
): Promise<boolean> {
  const expiry = new Date(Date.now() + expiryMinutes * 60 * 1000);

  const result = await db
    .update(users)
    .set({
      tempPasswordResetCode: code,
      tempCodeExpiry: expiry,
      updatedAt: new Date(),
    })
    .where(eq(users.email, email))
    .returning();

  return result.length > 0;
}

export async function verifyResetCode(email: string, code: string): Promise<{
  valid: boolean;
  expired?: boolean;
  user?: User;
}> {
  const user = await findUserByEmail(email);

  if (!user) {
    return { valid: false };
  }

  if (!user.tempPasswordResetCode || !user.tempCodeExpiry) {
    return { valid: false };
  }

  const now = new Date();
  if (now > user.tempCodeExpiry) {
    return { valid: false, expired: true };
  }

  if (user.tempPasswordResetCode !== code) {
    return { valid: false };
  }

  return { valid: true, user };
}

export async function resetPasswordWithCode(
  email: string,
  newPasswordHash: string
): Promise<boolean> {
  const result = await db
    .update(users)
    .set({
      password: newPasswordHash,
      // A new password signs the account out of every phone and every
      // browser.
      tokenVersion: nextTokenVersion(),
      webSessionVersion: nextWebSessionVersion(),
      tempPasswordResetCode: null,
      tempCodeExpiry: null,
      updatedAt: new Date(),
    })
    .where(eq(users.email, email))
    .returning();

  return result.length > 0;
}

/**
 * Password Reset - Admin Link Flow
 */

export async function setAdminResetLink(
  email: string,
  resetLink: string,
  expiryHours: number = 24
): Promise<boolean> {
  const expiry = new Date(Date.now() + expiryHours * 60 * 60 * 1000);

  const result = await db
    .update(users)
    .set({
      adminResetPasswordLink: resetLink,
      adminResetLinkExpiry: expiry,
      updatedAt: new Date(),
    })
    .where(eq(users.email, email))
    .returning();

  return result.length > 0;
}

export async function findUserByResetLink(resetLink: string): Promise<User | undefined> {
  const now = new Date();

  const [user] = await db
    .select()
    .from(users)
    .where(
      and(
        eq(users.adminResetPasswordLink, resetLink),
        gt(users.adminResetLinkExpiry, now)
      )
    )
    .limit(1);

  return user;
}

export async function resetPasswordWithLink(
  resetLink: string,
  newPasswordHash: string
): Promise<boolean> {
  const now = new Date();

  const result = await db
    .update(users)
    .set({
      password: newPasswordHash,
      // A new password signs the account out of every phone and every
      // browser.
      tokenVersion: nextTokenVersion(),
      webSessionVersion: nextWebSessionVersion(),
      adminResetPasswordLink: null,
      adminResetLinkExpiry: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(users.adminResetPasswordLink, resetLink),
        gt(users.adminResetLinkExpiry, now)
      )
    )
    .returning();

  return result.length > 0;
}

export async function validateResetLink(resetLink: string): Promise<boolean> {
  const user = await findUserByResetLink(resetLink);
  return !!user;
}

/**
 * Security Questions
 */

export async function getUserSecurityQuestions(
  userId: string
): Promise<SecurityQuestion[]> {
  return await db
    .select()
    .from(securityQuestions)
    .where(eq(securityQuestions.userId, userId));
}

export async function getRandomSecurityQuestion(
  email: string
): Promise<{ question: string; questionId: string } | null> {
  const user = await findUserByEmail(email);
  if (!user) return null;

  const questions = await getUserSecurityQuestions(user.id);
  if (!questions || questions.length === 0) return null;

  const randomIndex = Math.floor(Math.random() * questions.length);
  const selectedQuestion = questions[randomIndex];

  return {
    question: selectedQuestion.question,
    questionId: selectedQuestion.id,
  };
}

export async function verifySecurityAnswer(
  email: string,
  question: string,
  answer: string
): Promise<boolean> {
  const user = await findUserByEmail(email);
  if (!user) return false;

  const questions = await getUserSecurityQuestions(user.id);
  const matchingQuestion = questions.find((q) => q.question === question);

  if (!matchingQuestion) return false;

  const isValid = await bcrypt.compare(answer, matchingQuestion.answer);
  return isValid;
}

export async function addSecurityQuestion(
  userId: string,
  question: string,
  answerHash: string
): Promise<SecurityQuestion> {
  const [newQuestion] = await db
    .insert(securityQuestions)
    .values({
      userId,
      question,
      answer: answerHash,
    })
    .returning();

  return newQuestion;
}

/**
 * Admin Management
 */

export async function isUserAdmin(userId: string): Promise<boolean> {
  const [admin] = await db
    .select()
    .from(admins)
    .where(eq(admins.userId, userId))
    .limit(1);

  return !!admin;
}

/**
 * What the admin routes answer about an admin: the fields of the admin's own
 * record, and of the person only name, address, kind of account and
 * specialties. Each field is named here; a new column of either table is not
 * answered until it is added to this list.
 */
export interface AdminListEntry {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  adminStartDate: Date;
  createdAt: Date;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    accountType: User["accountType"];
    doctorSpecialty: string[];
  } | null;
}

export type AdminRecordView = Omit<AdminListEntry, "user">;

/** The admin record's fields that are answered, picked one by one. */
export function adminRecordView(row: AdminRecordView): AdminRecordView {
  return {
    id: row.id,
    userId: row.userId,
    firstName: row.firstName,
    lastName: row.lastName,
    email: row.email,
    adminStartDate: row.adminStartDate,
    createdAt: row.createdAt,
  };
}

const ADMIN_RECORD_COLUMNS = {
  id: admins.id,
  userId: admins.userId,
  firstName: admins.firstName,
  lastName: admins.lastName,
  email: admins.email,
  adminStartDate: admins.adminStartDate,
  createdAt: admins.createdAt,
};

interface AdminListRow extends AdminRecordView {
  personId: string | null;
  personFirstName: string | null;
  personLastName: string | null;
  personEmail: string | null;
  personAccountType: User["accountType"] | null;
  personSpecialties: string[] | null;
}

/** One row of the admin list as it is answered. */
export function adminListEntry(row: AdminListRow): AdminListEntry {
  return {
    ...adminRecordView(row),
    user:
      row.personId === null
        ? null
        : {
            id: row.personId,
            firstName: row.personFirstName ?? "",
            lastName: row.personLastName ?? "",
            email: row.personEmail ?? "",
            accountType: row.personAccountType as User["accountType"],
            doctorSpecialty: row.personSpecialties ?? [],
          },
  };
}

export async function getAllAdmins(): Promise<AdminListEntry[]> {
  const adminsList = await db
    .select({
      ...ADMIN_RECORD_COLUMNS,
      personId: users.id,
      personFirstName: users.firstName,
      personLastName: users.lastName,
      personEmail: users.email,
      personAccountType: users.accountType,
      personSpecialties: personSpecialtyNames(),
    })
    .from(admins)
    .leftJoin(users, eq(admins.userId, users.id));

  return adminsList.map(adminListEntry);
}

export async function addAdmin(userId: string): Promise<AdminRecordView | null> {
  const user = await findUserById(userId);
  if (!user) return null;

  // Check if already admin
  const existingAdmin = await isUserAdmin(userId);
  if (existingAdmin) return null;

  const [newAdmin] = await db
    .insert(admins)
    .values({
      userId: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
    })
    .returning(ADMIN_RECORD_COLUMNS);

  return newAdmin ? adminRecordView(newAdmin) : null;
}

export async function removeAdmin(adminId: string): Promise<boolean> {
  const result = await db
    .delete(admins)
    .where(eq(admins.id, adminId))
    .returning();

  return result.length > 0;
}

export async function findAdminById(adminId: string): Promise<Admin | undefined> {
  const [admin] = await db
    .select()
    .from(admins)
    .where(eq(admins.id, adminId))
    .limit(1);

  return admin;
}

export async function findAdminByUserId(userId: string): Promise<Admin | undefined> {
  const [admin] = await db
    .select()
    .from(admins)
    .where(eq(admins.userId, userId))
    .limit(1);

  return admin;
}

/**
 * Rate Limiting Helper (in-memory - consider Redis for production)
 */

const rateLimitMap = new Map<
  string,
  { lastRequest: number; requestCount: number }
>();

export function checkRateLimit(
  identifier: string,
  maxRequests: number = 5,
  windowMs: number = 60 * 60 * 1000 // 1 hour
): boolean {
  const now = Date.now();
  const rateLimitData = rateLimitMap.get(identifier) || {
    lastRequest: now,
    requestCount: 0,
  };

  // Reset window if expired
  if (now - rateLimitData.lastRequest > windowMs) {
    rateLimitMap.set(identifier, { lastRequest: now, requestCount: 1 });
    return true;
  }

  // Check if limit exceeded
  if (rateLimitData.requestCount >= maxRequests) {
    return false;
  }

  // Increment count
  rateLimitMap.set(identifier, {
    lastRequest: now,
    requestCount: rateLimitData.requestCount + 1,
  });

  return true;
}

/**
 * Cleanup expired entries (call periodically)
 */
export function cleanupRateLimitMap(): void {
  const now = Date.now();
  const oneHour = 60 * 60 * 1000;

  for (const [key, data] of rateLimitMap.entries()) {
    if (now - data.lastRequest > oneHour) {
      rateLimitMap.delete(key);
    }
  }
}
