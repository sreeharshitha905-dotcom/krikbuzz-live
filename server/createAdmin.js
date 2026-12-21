
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("./models/User");
require("dotenv").config();

async function createAdmin() {
    try {
        await mongoose.connect(process.env.MONGO_URI);

        const email = process.env.ADMIN_EMAIL;
        const password = process.env.ADMIN_PASSWORD;

        if (!email || !password) {
            console.log("Admin email or password missing in .env");
            return;
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        let user = await User.findOne({ email });

        if (user) {
            user.role = "Admin";
            user.password = hashedPassword;

            await user.save();

            console.log("Existing account updated to Admin");
        } else {
            user = new User({
                name: "Krikbuzz Admin",
                email,
                password: hashedPassword,
                role: "Admin"
            });

            await user.save();

            console.log("Admin account created successfully");
        }

    } catch (error) {
        console.log("Error:", error.message);
    } finally {
        await mongoose.disconnect();
    }
}

createAdmin();
