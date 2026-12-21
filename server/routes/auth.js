
const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");

const { verifyToken, verifyAdmin } = require("../middleware/auth");

const router = express.Router();

// ===============================
// FAN SIGNUP
// ===============================
router.post("/signup", async (req, res) => {
    try {
        const { name, email, password } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({
                message: "All fields are required"
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        const existingUser = await User.findOne({
            email: normalizedEmail
        });

        if (existingUser) {
            return res.status(409).json({
                message: "Email already registered"
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const user = new User({
            name: name.trim(),
            email: normalizedEmail,
            password: hashedPassword,
            role: "Fan"
        });

        await user.save();

        return res.status(201).json({
            message: "Fan signup successful"
        });

    } catch (error) {
        console.error("Signup error:", error.message);

        return res.status(500).json({
            message: "Signup server error"
        });
    }
});

// ===============================
// LOGIN
// ===============================
router.post("/login", async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                message: "Email and password are required"
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        const user = await User.findOne({
            email: normalizedEmail
        });

        console.log("Login email:", normalizedEmail);
        console.log("User found:", !!user);

        if (!user) {
            return res.status(401).json({
                message: "User not found. Please signup first."
            });
        }

        const isMatch = await bcrypt.compare(
            password,
            user.password
        );

        console.log("Password matched:", isMatch);

        if (!isMatch) {
            return res.status(401).json({
                message: "Incorrect password"
            });
        }

        if (!process.env.JWT_SECRET) {
            console.error("JWT_SECRET is missing");

            return res.status(500).json({
                message: "Server authentication configuration error"
            });
        }

        const token = jwt.sign(
            {
                userId: user._id,
                role: user.role
            },
            process.env.JWT_SECRET,
            {
                expiresIn: "1h"
            }
        );

        return res.status(200).json({
            message: "Login successful",
            token,
            role: user.role,
            name: user.name
        });

    } catch (error) {
        console.error("Login error:", error.message);

        return res.status(500).json({
            message: "Login server error"
        });
    }
});

// ===============================
// ADMIN TEST ROUTE
// ===============================
router.get("/admin", verifyToken, verifyAdmin, (req, res) => {
    return res.json({
        message: "Welcome Admin! Access granted."
    });
});

// ===============================
// EXPORT ROUTER
// ===============================
module.exports = router;
