export const movies = [
  {
    id: "f1",
    movie: "F1 The Movie",
    genre: "Drama, Olahraga",
    duration: "2 j 35 m",
    age: "13+",
    rating: "8,1",
    story:
      "Sonny Hayes kembali ke lintasan Formula 1 untuk menyelamatkan tim lamanya. Kali ini, saingan terberatnya justru rekan setimnya sendiri.",
    director: "Joseph Kosinski",
    cast: "Brad Pitt, Damson Idris, Kerry Condon",
  },
  {
    id: "superman",
    movie: "Superman",
    genre: "Aksi, Fantasi",
    duration: "2 j 9 m",
    age: "13+",
    rating: "7,5",
    story:
      "Saat dunia mulai meragukan niatnya, Clark Kent harus menentukan arti menjadi pahlawan di tengah konflik yang dipicu Lex Luthor.",
    director: "James Gunn",
    cast: "David Corenswet, Rachel Brosnahan",
  },
  {
    id: "elio",
    movie: "Elio",
    genre: "Animasi, Keluarga",
    duration: "1 j 39 m",
    age: "SU",
    rating: "7,0",
    story:
      "Elio mendadak dikira sebagai duta Bumi oleh sekumpulan alien. Di tempat asing itu, ia menemukan sahabat yang sama kesepiannya.",
    director: "Domee Shi, Madeline Sharafian, Adrian Molina",
    cast: "Yonas Kibreab, Zoe Saldaña",
  },
  {
    id: "ballerina",
    movie: "Ballerina",
    genre: "Aksi, Thriller",
    duration: "2 j 5 m",
    age: "17+",
    rating: "7,1",
    story:
      "Eve berlatih sebagai penari sekaligus pembunuh bayaran. Pencarian pembunuh ayahnya membawanya ke sebuah desa penuh rahasia.",
    director: "Len Wiseman",
    cast: "Ana de Armas, Keanu Reeves",
  },
  {
    id: "lilo",
    movie: "Lilo & Stitch",
    genre: "Komedi, Keluarga",
    duration: "1 j 48 m",
    age: "SU",
    rating: "7,2",
    story:
      "Lilo mengadopsi makhluk biru yang dikiranya anjing. Kekacauan yang dibawanya menguji sekaligus menyatukan keluarga kecil mereka.",
    director: "Dean Fleischer Camp",
    cast: "Maia Kealoha, Sydney Agudong",
  },
  {
    id: "badguys",
    movie: "The Bad Guys 2",
    genre: "Animasi, Komedi",
    duration: "1 j 44 m",
    age: "SU",
    rating: "7,4",
    story:
      "Wolf dan kawan-kawan ingin memulai hidup baru. Namun, sekelompok penjahat memaksa mereka menjalankan satu pencurian terakhir.",
    director: "Pierre Perifel",
    cast: "Sam Rockwell, Awkwafina, Marc Maron",
  },
] as const;
export const cinemas = [
  {
    id: "senayan",
    name: "Pijar Senayan",
    area: "Senayan, Jakarta Pusat",
    lat: -6.2252,
    lng: 106.7996,
    slots: ["12:30", "15:45", "19:15", "22:15"],
  },
  {
    id: "kemang",
    name: "Pijar Kemang",
    area: "Kemang, Jakarta Selatan",
    lat: -6.2605,
    lng: 106.8125,
    slots: ["12:00", "15:00", "18:30", "21:30"],
  },
  {
    id: "cikini",
    name: "Pijar Cikini",
    area: "Cikini, Jakarta Pusat",
    lat: -6.1896,
    lng: 106.8394,
    slots: ["11:00", "14:00", "17:15", "20:30"],
  },
] as const;
export const price = 140000,
  fee = 6000;
export function dayAt(date: Date, offset = 0) {
  return new Date(date.getTime() + 7 * 3600000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
}
export function screenings(now: Date) {
  const slots = [];
  for (let d = 0; d < 6; d++) {
    const day = dayAt(now, d);
    for (const [index, film] of movies.entries())
      for (const cinema of cinemas)
        for (const time of cinema.slots) {
          const startsAt = new Date(day + "T" + time + ":00+07:00");
          if (startsAt.getTime() <= now.getTime() + 5 * 60000) continue;
          slots.push({
            id: [film.id, cinema.id, day, time.replace(":", "")].join("_"),
            film: film.id,
            cinema: cinema.id,
            studio: ((index + 2) % 6) + 1,
            startsAt,
            day,
            time,
          });
        }
  }
  return slots;
}
export const sofas = Array.from("ABCDEF").flatMap((r) =>
  [1, 3, 5, 7].map((n) => r + n),
);
export function pair(sofa: string) {
  if (!sofas.includes(sofa)) throw Error("Nomor sofa tidak valid");
  return sofa + ", " + sofa[0] + (Number(sofa[1]) + 1);
}
