import { describe, it, expect } from "vitest";
import { buildLeagueBoard, initials, playerKey } from "@/lib/leagues";
import type { League, LeagueResult } from "@/types";

const L = (id: string, dateISO: string): League => ({ id, name: `League ${id}`, dateISO, note: "" });
const R = (leagueId: string, position: number, player: string, points: number, phone = ""): LeagueResult => ({
  leagueId, position, player, points, phone,
});

describe("league board", () => {
  const leagues = [L("oct", "2026-10-10"), L("nov", "2026-11-14"), L("dec", "2026-12-12")];
  const results = [
    R("oct", 1, "Ali Khan", 100, "0300 1234567"),
    R("oct", 2, "Sara Ahmed", 80),
    R("oct", 3, "Bilal", 60),
    R("nov", 1, "Sara Ahmed", 100),
    R("nov", 2, "ali khan", 80, "+92 300 1234567"), // same phone → same player
    R("nov", 3, "Omar", 60),
    R("dec", 1, "Omar", 100),
    R("dec", 2, "Bilal", 80),
    R("dec", 3, "Zain", 60),
    R("dec", 4, "Hamza", 40),
  ];

  it("adds up each player's points across every league, highest first", () => {
    const { ranking } = buildLeagueBoard(leagues, results);
    expect(ranking.map((p) => p.leagues)).toEqual([2, 2, 2, 2, 1, 1]);
    // Sara 180 and Ali 180 tie on points; both won a league → by name; they share rank 1.
    expect(ranking.slice(0, 2).map((p) => [p.rank, p.points])).toEqual([[1, 180], [1, 180]]);
    expect(ranking.slice(0, 2).map((p) => p.name).sort()).toEqual(["Sara Ahmed", "ali khan"]);
    expect(ranking.slice(2).map((p) => [p.rank, p.name, p.points])).toEqual([
      [3, "Omar", 160],
      [4, "Bilal", 140],
      [5, "Zain", 60],
      [6, "Hamza", 40],
    ]);
  });

  it("the name shown is the one from the player's latest league", () => {
    const ali = buildLeagueBoard(leagues, results).ranking.find((p) => p.points === 180 && p.name.toLowerCase() === "ali khan");
    expect(ali?.name).toBe("ali khan"); // November is newer than October
  });

  it("lists leagues newest first with their full standings + winner", () => {
    const { leagues: list } = buildLeagueBoard(leagues, results);
    expect(list.map((l) => [l.id, l.players, l.winner])).toEqual([
      ["dec", 4, "Omar"],
      ["nov", 3, "Sara Ahmed"],
      ["oct", 3, "Ali Khan"],
    ]);
    expect(list[0].standings.map((s) => [s.position, s.name, s.points])).toEqual([
      [1, "Omar", 100], [2, "Bilal", 80], [3, "Zain", 60], [4, "Hamza", 40],
    ]);
  });

  it("photos follow the player into the ranking and every league's standings", () => {
    const board = buildLeagueBoard(leagues, results, (r) => (r.phone ? "/api/photos/ali" : undefined));
    expect(board.ranking.filter((p) => p.photo).map((p) => p.photo)).toEqual(["/api/photos/ali"]);
    const oct = board.leagues.find((l) => l.id === "oct")!;
    expect(oct.standings[0]).toMatchObject({ name: "Ali Khan", photo: "/api/photos/ali" });
  });

  it("results for a league missing from the Leagues tab still count; empty rows are skipped", () => {
    const board = buildLeagueBoard([], [R("x", 1, "Ali", 10), R("x", 2, "  ", 5)]);
    expect(board.leagues).toEqual([expect.objectContaining({ id: "x", name: "x", players: 1 })]);
    expect(board.ranking).toHaveLength(1);
  });

  it("player keys: phone (any format) beats name; names ignore case + spaces", () => {
    expect(playerKey({ phone: "+92 300-1234567", player: "A" })).toBe(playerKey({ phone: "03001234567", player: "B" }));
    expect(playerKey({ phone: "", player: " Ali  Khan " })).toBe(playerKey({ phone: "", player: "ali khan" }));
    expect(initials("Ali Raza Khan")).toBe("AK");
  });
});
