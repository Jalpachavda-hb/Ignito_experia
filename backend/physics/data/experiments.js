/** Complete 209-experiment Physics Virtual Laboratory catalogue. */
import { EXPERIMENTS_PART_1 } from "./experimentsPart1.js";
import { EXPERIMENTS_PART_2 } from "./experimentsPart2.js";

export const PHYSICS_EXPERIMENTS = [...EXPERIMENTS_PART_1, ...EXPERIMENTS_PART_2];
export const EXPERIMENTS_BY_ID = new Map(PHYSICS_EXPERIMENTS.map((e) => [e.id, e]));
