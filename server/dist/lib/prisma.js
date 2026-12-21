import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { env } from "../config/env.js";
export const prisma = new PrismaClient();
export async function ensureAdminSeeded() {
    const existing = await prisma.user.findFirst({
        where: {
            OR: [
                { role: "admin" },
                { phone: env.adminPhone },
                { email: env.adminEmail },
            ],
        },
    });
    if (!existing) {
        const passwordHash = await bcrypt.hash(env.adminPassword, 10);
        await prisma.user.create({
            data: {
                name: env.adminName,
                phone: env.adminPhone,
                email: env.adminEmail,
                passwordHash,
                role: "admin",
                isActive: true,
            },
        });
        console.log(`Seeded admin account (phone: ${env.adminPhone})`);
    }
}
//# sourceMappingURL=prisma.js.map