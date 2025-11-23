import type { Express, Request, Response } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import session from "express-session";
import ConnectPg from "connect-pg-simple";
import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import { type User as SelectUser } from "@shared/schema";
import { scrypt, randomBytes, timingSafeEqual } from "crypto";
import { promisify } from "util";
import { insertUserSchema, insertDailyTaskSchema, insertMoodLogSchema, insertAppointmentSchema, insertMedicationSchema } from "@shared/schema";

const scryptAsync = promisify(scrypt);
const crypto = {
  hash: async (password: string) => {
    const salt = randomBytes(16).toString("hex");
    const buf = (await scryptAsync(password, salt, 64)) as Buffer;
    return `${buf.toString("hex")}.${salt}`;
  },
  compare: async (suppliedPassword: string, storedPassword: string) => {
    const [hashedPassword, salt] = storedPassword.split(".");
    const hashedPasswordBuf = Buffer.from(hashedPassword, "hex");
    const suppliedPasswordBuf = (await scryptAsync(
      suppliedPassword,
      salt,
      64,
    )) as Buffer;
    return timingSafeEqual(hashedPasswordBuf, suppliedPasswordBuf);
  },
};

declare global {
  namespace Express {
    interface User extends SelectUser {}
  }
}

export async function registerRoutes(app: Express): Promise<Server> {
  // Session configuration
  const PgStore = ConnectPg(session);
  app.use(
    session({
      store: new PgStore({
        conString: process.env.DATABASE_URL!,
        createTableIfMissing: true,
      }),
      secret: process.env.SESSION_SECRET || "ishraq-secret-key-change-in-production",
      resave: false,
      saveUninitialized: false,
      cookie: {
        maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
      },
    })
  );

  app.use(passport.initialize());
  app.use(passport.session());

  // Passport configuration
  passport.use(
    new LocalStrategy(async (username, password, done) => {
      try {
        const user = await storage.getUserByUsername(username);
        if (!user || !(await crypto.compare(password, user.password))) {
          return done(null, false, { message: "اسم المستخدم أو كلمة المرور غير صحيحة" });
        }
        return done(null, user);
      } catch (err) {
        return done(err);
      }
    })
  );

  passport.serializeUser((user, done) => done(null, user.id));
  passport.deserializeUser(async (id: string, done) => {
    try {
      const user = await storage.getUser(id);
      done(null, user);
    } catch (err) {
      done(err);
    }
  });

  // Auth middleware
  const requireAuth = (req: Request, res: Response, next: Function) => {
    if (req.isAuthenticated()) {
      return next();
    }
    res.status(401).json({ message: "يجب تسجيل الدخول" });
  };

  // Authentication routes
  app.post("/api/auth/register", async (req, res) => {
    try {
      const userData = insertUserSchema.parse(req.body);
      
      const existingUser = await storage.getUserByUsername(userData.username);
      if (existingUser) {
        return res.status(400).json({ message: "اسم المستخدم موجود بالفعل" });
      }

      const hashedPassword = await crypto.hash(userData.password);
      const user = await storage.createUser({
        ...userData,
        password: hashedPassword,
      });

      // Create initial recovery stats for the user
      await storage.createRecoveryStats({
        userId: user.id,
        recoveryDays: 0,
        ishraqPoints: 0,
      });

      req.login(user, (err) => {
        if (err) throw err;
        res.json({ id: user.id, username: user.username, name: user.name });
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message || "خطأ في التسجيل" });
    }
  });

  app.post("/api/auth/login", passport.authenticate("local"), (req, res) => {
    const user = req.user as SelectUser;
    res.json({ id: user.id, username: user.username, name: user.name });
  });

  app.post("/api/auth/logout", (req, res) => {
    req.logout((err) => {
      if (err) return res.status(500).json({ message: "خطأ في تسجيل الخروج" });
      res.json({ message: "تم تسجيل الخروج بنجاح" });
    });
  });

  app.get("/api/auth/me", requireAuth, (req, res) => {
    const user = req.user as SelectUser;
    res.json({ id: user.id, username: user.username, name: user.name });
  });

  // Recovery stats routes
  app.get("/api/recovery-stats", requireAuth, async (req, res) => {
    try {
      const userId = (req.user as SelectUser).id;
      const stats = await storage.getRecoveryStats(userId);
      res.json(stats);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/recovery-stats", requireAuth, async (req, res) => {
    try {
      const userId = (req.user as SelectUser).id;
      const { recoveryDays, ishraqPoints } = req.body;
      const updated = await storage.updateRecoveryStats(userId, recoveryDays, ishraqPoints);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Daily tasks routes
  app.get("/api/daily-tasks", requireAuth, async (req, res) => {
    try {
      const userId = (req.user as SelectUser).id;
      const taskDate = req.query.date as string || new Date().toISOString().split('T')[0];
      const tasks = await storage.getDailyTasks(userId, taskDate);
      res.json(tasks);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/daily-tasks", requireAuth, async (req, res) => {
    try {
      const userId = (req.user as SelectUser).id;
      const taskData = insertDailyTaskSchema.parse({ ...req.body, userId });
      const task = await storage.createDailyTask(taskData);
      res.json(task);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/daily-tasks/:id/toggle", requireAuth, async (req, res) => {
    try {
      const task = await storage.toggleTaskCompletion(req.params.id);
      if (!task) {
        return res.status(404).json({ message: "المهمة غير موجودة" });
      }
      res.json(task);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Mood logs routes
  app.get("/api/mood-logs", requireAuth, async (req, res) => {
    try {
      const userId = (req.user as SelectUser).id;
      const days = req.query.days ? parseInt(req.query.days as string) : 7;
      const logs = await storage.getMoodLogs(userId, days);
      res.json(logs);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/mood-logs", requireAuth, async (req, res) => {
    try {
      const userId = (req.user as SelectUser).id;
      const logData = insertMoodLogSchema.parse({ ...req.body, userId });
      const log = await storage.createMoodLog(logData);
      res.json(log);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Appointments routes
  app.get("/api/appointments", requireAuth, async (req, res) => {
    try {
      const userId = (req.user as SelectUser).id;
      const appointments = await storage.getUpcomingAppointments(userId);
      res.json(appointments);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/appointments", requireAuth, async (req, res) => {
    try {
      const userId = (req.user as SelectUser).id;
      const appointmentData = insertAppointmentSchema.parse({ ...req.body, userId });
      const appointment = await storage.createAppointment(appointmentData);
      res.json(appointment);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Medications routes
  app.get("/api/medications", requireAuth, async (req, res) => {
    try {
      const userId = (req.user as SelectUser).id;
      const medicationDate = req.query.date as string || new Date().toISOString().split('T')[0];
      const medications = await storage.getMedications(userId, medicationDate);
      res.json(medications);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/medications", requireAuth, async (req, res) => {
    try {
      const userId = (req.user as SelectUser).id;
      const medicationData = insertMedicationSchema.parse({ ...req.body, userId });
      const medication = await storage.createMedication(medicationData);
      res.json(medication);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/medications/:id/toggle", requireAuth, async (req, res) => {
    try {
      const medication = await storage.toggleMedicationTaken(req.params.id);
      if (!medication) {
        return res.status(404).json({ message: "الدواء غير موجود" });
      }
      res.json(medication);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
