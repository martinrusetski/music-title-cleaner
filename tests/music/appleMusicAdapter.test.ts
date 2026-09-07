import { describe, expect, it } from "vitest";
import { parseMusicChunkOutput } from "../../src/music/appleMusicAdapter";

const recordPrefix = '[{"persistentId":"ABC","databaseId":"1","name":"Song","album":"Album","artist":"Artist","albumArtist":"Artist","cloudStatus":"matched","trackClass":"file track","mediaKind":"song","releaseDate":null,"sortName":"","sortAlbum":"","trackNumber":1,"discNumber":1,"trackCount":1,"discCount":1,';

describe("parseMusicChunkOutput", () => {
  it("decodes the framed protocol without locale-sensitive JSON", () => {
    const escape = "\x1d";
    const record = [
      "SABC",
      "S1",
      `SLine 1\nLine 2 ${escape}f ${escape}r ${escape}e`,
      "SAlbum",
      "SArtist",
      "SArtist",
      "Smatched",
      "Sfile track",
      "Ssong",
      "N",
      "S",
      "S",
      "D1",
      "D1",
      "D10",
      "D1",
      "D123,45",
      "B0",
      "B1",
    ].join("\x1f");

    const [track] = parseMusicChunkOutput(`MTN1\x1e${record}\n`);
    expect(track).toEqual({
      persistentId: "ABC",
      databaseId: "1",
      name: "Line 1\nLine 2 \x1f \x1e \x1d",
      album: "Album",
      artist: "Artist",
      albumArtist: "Artist",
      cloudStatus: "matched",
      trackClass: "file track",
      mediaKind: "song",
      releaseDate: null,
      sortName: "",
      sortAlbum: "",
      trackNumber: 1,
      discNumber: 1,
      trackCount: 10,
      discCount: 1,
      duration: 123.45,
      compilation: false,
      hasLocation: true,
    });
  });

  it("accepts the legacy locale-formatted decimal that caused the live JSON failure", () => {
    const raw = `${recordPrefix}"duration":123,45,"compilation":false,"hasLocation":true}]`;
    expect(parseMusicChunkOutput(raw)[0]?.duration).toBe(123.45);
  });

  it("normalizes the locale-independent quoted duration emitted by the fixed script", () => {
    const raw = `${recordPrefix}"duration":"123,45","compilation":false,"hasLocation":true}]`;
    expect(parseMusicChunkOutput(raw)[0]?.duration).toBe(123.45);
  });
});
