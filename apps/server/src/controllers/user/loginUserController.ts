import prisma from "@repo/db/client";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import { Request, Response } from "express";
import { getJwtSecret } from "../../config/jwt";

const googleClient = new OAuth2Client();

export default async function loginUserController(req: Request, res: Response) {
    const { id_token } = req.body ?? {};
    if (typeof id_token !== "string" || !id_token) {
        res.status(400).json({
            success: false,
            error: "Missing Google id_token"
        });
        return;
    }

    let googleUser;
    try {
        const ticket = await googleClient.verifyIdToken({
            idToken: id_token,
            audience: process.env.GOOGLE_CLIENT_ID,
        });
        googleUser = ticket.getPayload();
    } catch (error) {
        res.status(401).json({
            success: false,
            error: "Invalid Google id_token"
        });
        return;
    }

    if (!googleUser?.email || !googleUser.email_verified) {
        res.status(401).json({
            success: false,
            error: "Google account email is not verified"
        });
        return;
    }

    try {
        const email = googleUser.email;
        const name = googleUser.name ?? email;

        // Check if user exists
        const existingUser = await prisma.users.findFirst({
            where: {
                email,
            },
        });

        let myUser;

        if (existingUser) {
            // Update existing user
            myUser = await prisma.users.update({
                where: { email },
                data: {
                    name,
                    image: googleUser.picture,
                    provider: "google",
                    oauth_id: googleUser.sub,
                },
            });
        } else {
            // Create new user
            myUser = await prisma.users.create({
                data: {
                    email,
                    name,
                    image: googleUser.picture,
                    provider: "google",
                    oauth_id: googleUser.sub,
                },
            });
        }

        // Create JWT token
        const jwtPayload = {
            name: myUser.name,
            email: myUser.email,
            id: myUser.id,
        };

        const token = jwt.sign(jwtPayload, getJwtSecret(), {
            expiresIn: "365d",
        });

        res.json({
            success: true,
            user: myUser,
            token: token
        });
        return;

    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            error: "Authentication failed"
        });
        return;
    }
}
