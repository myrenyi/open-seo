import { describe, expect, it } from "vitest";
import {
  detectKeywordLanguage,
  filterEnglishKeywords,
  isEnglishKeyword,
} from "./text-language";

describe("detectKeywordLanguage", () => {
  it("keeps plain English queries", () => {
    for (const kw of [
      "robotic laser station",
      "5 axis laser cutting",
      "bone plate",
      "hospital beds china",
      "best price",
    ]) {
      expect(detectKeywordLanguage(kw)).toBe("english");
    }
  });

  it("flags non-Latin scripts", () => {
    for (const kw of [
      "和睦家",
      "深圳割包皮",
      "питон пластина",
      "медицинское оборудование",
      "夹具",
    ]) {
      expect(detectKeywordLanguage(kw)).toBe("foreign");
    }
  });

  it("flags scripts outside the Latin alphabet", () => {
    // Burmese shows up in GSC query lists and is invisible to a
    // block-by-block check — U+1000..U+109F was not covered before.
    for (const kw of ["စက်လှေကား", "ဓာတ်လှေကား", "বাংলা", "தமிழ்", "ქართული"]) {
      expect(detectKeywordLanguage(kw)).toBe("foreign");
    }
  });

  it("flags romanised European queries without diacritics", () => {
    for (const kw of [
      "graissage ascenseur",
      "tecnologia de elevacion",
      "verstellmodule",
      "daj neku sliku",
      "cnc drehen",
      "cnc fraisage",
      "fresatura cnc",
      "roboterpalettierer",
      "tubkondensorer",
      "buchse mmbx",
      "stecker mbx",
      "mbx steckverbinder",
      "kalrez lieferant",
      "farmaceutische opslag",
      "bolsas en rollos continuos",
      "placa cervical",
      "tornillo de cortical humano",
      "clavo intramedular femur",
      "haste de tibia",
      "poches single use 3d",
      "placas volares",
    ]) {
      expect(detectKeywordLanguage(kw)).toBe("foreign");
    }
  });

  it("flags whole foreign words that look English", () => {
    // German/French spell "technology" with an -e, so a substring rule can
    // never separate them from the English spelling.
    for (const kw of [
      "hebetechnologie",
      "hubheber",
      "drahtseil hebetechnik",
      "levage et la traction",
      "technologie de levage",
      "cnc drehen",
      "roboterpalettierer",
      "tubkondensorer",
      "buchse mmbx",
      "stecker mbx",
      "konektor",
      "artroscopia",
      "forgiatura",
      "soudure cabine",
      "mapeamento laser",
      "gambar",
      "nazywa",
      "paletizzatore",
      "usinage piece",
    ]) {
      expect(detectKeywordLanguage(kw)).toBe("foreign");
    }
  });

  it("does not flag English words that merely contain a foreign fragment", () => {
    for (const kw of [
      "hybrid press brake",
      "150 ton press brake china",
      "robot-assisted coating pretreatment system",
      "pins for broken bones",
      "commercial air conditioning roker",
      "pocket knife",
      "placebo effect",
      "china cnc machining precision flange",
      "qma flange mount connectors",
      "angle flange",
      "industrial pipe flange",
      "peso unit",
      "price in pesos",
    ]) {
      expect(detectKeywordLanguage(kw)).toBe("english");
    }
  });

  it("flags latin queries with foreign diacritics", () => {
    for (const kw of [
      "Lagerstärke",
      "günstige Arzneimittel",
      "création site web",
      "niño ropa",
      "công cụ cắt",
    ]) {
      expect(detectKeywordLanguage(kw)).toBe("foreign");
    }
  });

  it("flags ascii-only Spanish, Portuguese and Indonesian queries", () => {
    for (const kw of [
      "corte laser acero inoxidable",
      "precio de barras de acero",
      "qualidade do produto",
      "harga mesin-cutting",
      "laser industriel acier inoxydable",
      "equipo de corte laser",
    ]) {
      expect(detectKeywordLanguage(kw)).toBe("foreign");
    }
  });

  it("flags compound nouns with no function word", () => {
    // German compounds and Spanish elevator terms carry no der/die/fuer, so a
    // function-word-only list misses them entirely.
    for (const kw of [
      "aufzug sicherheitsbremse",
      "aufzugssicherheit",
      "schienen heben",
      "aufzug fangvorrichtung",
      "aufzugsbremsen",
      "aufzugsinstallation",
      "aufzugsschacht reinigung intervall",
      "seguridad para ascensores",
    ]) {
      expect(detectKeywordLanguage(kw)).toBe("foreign");
    }
  });

  it("flags foreign function words", () => {
    for (const kw of [
      "Preis für Arzneimittel",
      "chercher un fournisseur",
      "buscar proveedor",
      "прибор для резки",
    ]) {
      expect(detectKeywordLanguage(kw)).toBe("foreign");
    }
  });

  it("does not flag English words that overlap with other languages", () => {
    for (const kw of [
      "die cutting machine",
      "is the best supplier",
      "la machine",
      "for laser cutting",
      "in stock",
    ]) {
      expect(detectKeywordLanguage(kw)).toBe("english");
    }
  });

  it("treats an empty query as English rather than dropping it", () => {
    expect(detectKeywordLanguage("")).toBe("english");
    expect(isEnglishKeyword("   ")).toBe(true);
  });
});

describe("filterEnglishKeywords", () => {
  it("keeps only English rows", () => {
    const rows = [
      { keyword: "bone plate" },
      { keyword: "Preis für Stahl" },
      { keyword: "医疗床" },
      { keyword: "laser cutter" },
    ];
    expect(filterEnglishKeywords(rows).map((r) => r.keyword)).toEqual([
      "bone plate",
      "laser cutter",
    ]);
  });
});
