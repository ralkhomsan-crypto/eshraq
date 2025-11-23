import { drizzle } from 'drizzle-orm/neon-http';
import { neon } from '@neondatabase/serverless';
import { eq, and, desc } from 'drizzle-orm';
import * as schema from "@shared/schema";
import type {
  User, InsertUser,
  RecoveryStats, InsertRecoveryStats,
  DailyTask, InsertDailyTask,
  MoodLog, InsertMoodLog,
  Appointment, InsertAppointment,
  Medication, InsertMedication
} from "@shared/schema";

const sql = neon(process.env.DATABASE_URL!);
const db = drizzle(sql, { schema });

export interface IStorage {
  // User operations
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;

  // Recovery stats operations
  getRecoveryStats(userId: string): Promise<RecoveryStats | undefined>;
  createRecoveryStats(stats: InsertRecoveryStats): Promise<RecoveryStats>;
  updateRecoveryStats(userId: string, recoveryDays: number, ishraqPoints: number): Promise<RecoveryStats | undefined>;

  // Daily tasks operations
  getDailyTasks(userId: string, taskDate: string): Promise<DailyTask[]>;
  createDailyTask(task: InsertDailyTask): Promise<DailyTask>;
  toggleTaskCompletion(taskId: string): Promise<DailyTask | undefined>;

  // Mood logs operations
  getMoodLogs(userId: string, days?: number): Promise<MoodLog[]>;
  createMoodLog(log: InsertMoodLog): Promise<MoodLog>;

  // Appointments operations
  getUpcomingAppointments(userId: string): Promise<Appointment[]>;
  createAppointment(appointment: InsertAppointment): Promise<Appointment>;

  // Medications operations
  getMedications(userId: string, medicationDate: string): Promise<Medication[]>;
  createMedication(medication: InsertMedication): Promise<Medication>;
  toggleMedicationTaken(medicationId: string): Promise<Medication | undefined>;
}

export class DbStorage implements IStorage {
  // User operations
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(schema.users).where(eq(schema.users.id, id));
    return user;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(schema.users).where(eq(schema.users.username, username));
    return user;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(schema.users).values(insertUser).returning();
    return user;
  }

  // Recovery stats operations
  async getRecoveryStats(userId: string): Promise<RecoveryStats | undefined> {
    const [stats] = await db.select().from(schema.recoveryStats)
      .where(eq(schema.recoveryStats.userId, userId));
    return stats;
  }

  async createRecoveryStats(stats: InsertRecoveryStats): Promise<RecoveryStats> {
    const [newStats] = await db.insert(schema.recoveryStats).values(stats).returning();
    return newStats;
  }

  async updateRecoveryStats(userId: string, recoveryDays: number, ishraqPoints: number): Promise<RecoveryStats | undefined> {
    const [updated] = await db.update(schema.recoveryStats)
      .set({ recoveryDays, ishraqPoints, lastUpdated: new Date() })
      .where(eq(schema.recoveryStats.userId, userId))
      .returning();
    return updated;
  }

  // Daily tasks operations
  async getDailyTasks(userId: string, taskDate: string): Promise<DailyTask[]> {
    return await db.select().from(schema.dailyTasks)
      .where(and(
        eq(schema.dailyTasks.userId, userId),
        eq(schema.dailyTasks.taskDate, taskDate)
      ));
  }

  async createDailyTask(task: InsertDailyTask): Promise<DailyTask> {
    const [newTask] = await db.insert(schema.dailyTasks).values(task).returning();
    return newTask;
  }

  async toggleTaskCompletion(taskId: string): Promise<DailyTask | undefined> {
    const [task] = await db.select().from(schema.dailyTasks).where(eq(schema.dailyTasks.id, taskId));
    if (!task) return undefined;
    
    const [updated] = await db.update(schema.dailyTasks)
      .set({ completed: !task.completed })
      .where(eq(schema.dailyTasks.id, taskId))
      .returning();
    return updated;
  }

  // Mood logs operations
  async getMoodLogs(userId: string, days: number = 7): Promise<MoodLog[]> {
    return await db.select().from(schema.moodLogs)
      .where(eq(schema.moodLogs.userId, userId))
      .orderBy(desc(schema.moodLogs.logDate))
      .limit(days);
  }

  async createMoodLog(log: InsertMoodLog): Promise<MoodLog> {
    const [newLog] = await db.insert(schema.moodLogs).values(log).returning();
    return newLog;
  }

  // Appointments operations
  async getUpcomingAppointments(userId: string): Promise<Appointment[]> {
    return await db.select().from(schema.appointments)
      .where(eq(schema.appointments.userId, userId))
      .orderBy(schema.appointments.appointmentDate);
  }

  async createAppointment(appointment: InsertAppointment): Promise<Appointment> {
    const [newAppointment] = await db.insert(schema.appointments).values(appointment).returning();
    return newAppointment;
  }

  // Medications operations
  async getMedications(userId: string, medicationDate: string): Promise<Medication[]> {
    return await db.select().from(schema.medications)
      .where(and(
        eq(schema.medications.userId, userId),
        eq(schema.medications.medicationDate, medicationDate)
      ));
  }

  async createMedication(medication: InsertMedication): Promise<Medication> {
    const [newMedication] = await db.insert(schema.medications).values(medication).returning();
    return newMedication;
  }

  async toggleMedicationTaken(medicationId: string): Promise<Medication | undefined> {
    const [medication] = await db.select().from(schema.medications).where(eq(schema.medications.id, medicationId));
    if (!medication) return undefined;
    
    const [updated] = await db.update(schema.medications)
      .set({ taken: !medication.taken })
      .where(eq(schema.medications.id, medicationId))
      .returning();
    return updated;
  }
}

export const storage = new DbStorage();
