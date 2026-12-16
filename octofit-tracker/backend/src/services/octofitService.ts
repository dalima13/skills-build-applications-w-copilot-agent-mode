import mongoose from 'mongoose';
import { Activity, Team, User, Workout } from '../models/index.js';

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

export async function listActivities() {
  return Activity.find().lean();
}

export async function createActivity(input: unknown) {
  if (!input || typeof input !== 'object') throw httpError(400, 'Activity input is required');
  const { userId, teamId, type, minutes } = input as { userId?: unknown; teamId?: unknown; type?: unknown; minutes?: unknown };
  if (typeof userId !== 'string' || typeof teamId !== 'string' || typeof type !== 'string' || !type.trim()) {
    throw httpError(400, 'Invalid activity input');
  }
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) {
    throw httpError(400, 'Minutes must be a positive number');
  }
  if (!mongoose.isValidObjectId(userId) || !mongoose.isValidObjectId(teamId)) {
    throw httpError(400, 'Invalid user or team ID');
  }
  const [user, team] = await Promise.all([User.findById(userId), Team.findById(teamId)]);
  if (!user || !team) throw httpError(404, 'User or team not found');
  const activity = await Activity.create({
    user: user._id,
    team: team._id,
    type: type.trim(),
    minutes,
    points: minutes,
    occurredAt: new Date(),
  });
  return activity.toObject();
}

export async function listTeams() {
  return Team.find().lean();
}

export async function createTeam(input: unknown) {
  if (!input || typeof input !== 'object') throw httpError(400, 'Team input is required');
  const { name, mascot, members = [] } = input as { name?: unknown; mascot?: unknown; members?: unknown };
  if (typeof name !== 'string' || !name.trim()) throw httpError(400, 'Team name is required');
  if (typeof mascot !== 'string' || !mascot.trim()) throw httpError(400, 'Team mascot is required');
  if (!Array.isArray(members)) throw httpError(400, 'Team members must be an array');
  if (members.some((member) => typeof member !== 'string' || !mongoose.isValidObjectId(member))) {
    throw httpError(400, 'Invalid team member ID');
  }
  const memberIds = [...new Set(members as string[])];
  const foundMembers = await User.countDocuments({ _id: { $in: memberIds } });
  if (memberIds.length > 0 && foundMembers !== memberIds.length) throw httpError(404, 'Team member not found');
  return (await Team.create({ name: name.trim(), mascot: mascot.trim(), members: memberIds })).toObject();
}

export async function getLeaderboard() {
  const totals = await Activity.aggregate([
    { $group: { _id: '$team', totalPoints: { $sum: '$points' } } },
  ]);
  const teams = await Team.find({ _id: { $in: totals.map((entry) => entry._id) } }).lean();
  const teamNames = new Map(teams.map((team) => [team._id.toString(), team.name]));
  return totals
    .map((entry) => ({
      teamName: teamNames.get(entry._id.toString()) ?? 'Unknown team',
      totalPoints: entry.totalPoints,
    }))
    .sort((left, right) => right.totalPoints - left.totalPoints)
    .map((entry, index) => ({ ...entry, rank: index + 1 }));
}

export async function suggestWorkouts(userEmail: string) {
  const user = await User.findOne({ email: userEmail });
  if (!user) throw httpError(404, 'User not found');
  const recent = await Activity.findOne({ user: user._id }).sort({ occurredAt: -1 }).lean();
  const focus = recent?.type === 'strength' ? 'strength' : user.fitnessGoal || recent?.type || '';
  let workout = await Workout.findOne({ focus }).lean();
  if (!workout) workout = await Workout.findOne().lean();
  if (!workout) return [];
  const reason = recent
    ? `Recommended for ${recent.type} activity and your ${focus} goal.`
    : `Recommended for your ${focus} goal.`;
  return [{ ...workout, reason }];
}

export { User };
