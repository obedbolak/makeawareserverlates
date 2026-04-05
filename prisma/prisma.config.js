const path = require("path");
const dotenv = require("dotenv");

dotenv.config({ path: path.join(__dirname, "..", ".env") });

module.exports = {
  earlyAccess: true,
  schema: path.join(__dirname, "schema.prisma"),

  migrate: {
    async development() {
      return {
        url: process.env.DATABASE_URL,
      };
    },
    async production() {
      return {
        url: process.env.DATABASE_URL,
      };
    },
  },

  studio: {
    async development() {
      return {
        url: process.env.DATABASE_URL,
      };
    },
  },
};
