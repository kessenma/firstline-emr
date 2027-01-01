// apps/web/app/api/doctors/available-specialties/route.ts
import { NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { db } from "@/db";
import { users } from "@/db/schema/users";
import { eq, and } from "drizzle-orm";
import { CLINICIAN } from "@firstline/shared/user";
import { personHasSpecialtyList, personHoldsSpecialty, personSpecialtyNames } from "@/lib/specialties/read";
import { demoAccountFilter } from "@/lib/demo/spaceFilter";

// Which specialties have a clinician, for the patient list's specialty picker: staff only.
export async function GET(request: Request) {
  try {
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Query all authorized doctors with their specialties
    const doctors = await db
      .select({
        id: users.id,
        email: users.email,
        firstName: users.firstName,
        lastName: users.lastName,
        doctorSpecialty: personSpecialtyNames(),
      })
      .from(users)
      .where(
        and(
          eq(users.accountType, CLINICIAN),
          eq(users.authorized, true),
          personHasSpecialtyList(),
          // On a demo: the seeded clinic and the visitor's own (their telehealth clinicians
          // included), never another visitor's accounts. Every account elsewhere.
          demoAccountFilter(session)
        )
      );

    // Extract all unique specialties from doctors
    const availableSpecialties = new Set<string>();

    doctors.forEach((doctor) => {
      if (doctor.doctorSpecialty && Array.isArray(doctor.doctorSpecialty)) {
        doctor.doctorSpecialty.forEach((specialty) => {
          if (specialty) {
            availableSpecialties.add(specialty);
          }
        });
      }
    });

    return NextResponse.json({
      availableSpecialties: Array.from(availableSpecialties).sort(),
      doctorCount: doctors.length,
    });
  } catch (error) {
    console.error("Error fetching available specialties:", error);
    return NextResponse.json(
      { error: "Failed to fetch available specialties" },
      { status: 500 }
    );
  }
}

// Endpoint to check if a specific specialty has doctors
export async function POST(request: Request) {
  try {
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { specialty } = await request.json();

    if (!specialty) {
      return NextResponse.json(
        { error: "Specialty is required" },
        { status: 400 }
      );
    }

    // Query doctors with the specific specialty
    const doctorsWithSpecialty = await db
      .select({
        id: users.id,
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
      })
      .from(users)
      .where(
        and(
          eq(users.accountType, CLINICIAN),
          eq(users.authorized, true),
          personHasSpecialtyList(),
          personHoldsSpecialty(specialty),
          demoAccountFilter(session)
        )
      );

    const hasDoctors = doctorsWithSpecialty.length > 0;

    return NextResponse.json({
      specialty,
      hasDoctors,
      doctorCount: doctorsWithSpecialty.length,
      doctors: hasDoctors
        ? doctorsWithSpecialty.map((d) => ({
            id: d.id,
            name: `${d.firstName} ${d.lastName}`,
          }))
        : [],
    });
  } catch (error) {
    console.error("Error checking specialty availability:", error);
    return NextResponse.json(
      { error: "Failed to check specialty availability" },
      { status: 500 }
    );
  }
}
