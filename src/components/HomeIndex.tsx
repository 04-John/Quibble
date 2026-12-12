import { connection } from "next/server";
import { HomeIndexBand } from "./HomeIndexBand";
import { readHomeIndex } from "./home-reads";

/** 01's index band from `GET /api/index`; nothing when the index cannot be read. */
export async function HomeIndex() {
  await connection();
  const index = await readHomeIndex();
  return index ? <HomeIndexBand index={index} /> : null;
}
