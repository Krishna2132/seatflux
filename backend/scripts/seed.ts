import 'dotenv/config';
import { closePool, query } from '../src/config/database';
import { loadEnv } from '../src/config/env';

interface SeedEvent {
  eventCode: string;
  name: string;
  description: string;
  venue: string;
  category: string;
  daysOffset: number;
  price: string;
  totalSeats: number;
  availableSeats: number;
}

function addDays(days: number): Date {
  const target = new Date();
  target.setUTCDate(target.getUTCDate() + days);
  target.setUTCHours(18, 30, 0, 0);
  return target;
}

const DEMO_EVENTS: SeedEvent[] = [
  {
    eventCode: 'SF-CON-2026-01',
    name: 'Midnight Symphony Live',
    description: 'An orchestral evening featuring contemporary film scores and acoustic ensembles.',
    venue: 'Grand Civic Auditorium, Mumbai',
    category: 'Concert',
    daysOffset: 5,
    price: '79.99',
    totalSeats: 250,
    availableSeats: 6,
  },
  {
    eventCode: 'SF-CNF-2026-02',
    name: 'Cloud & Systems Engineering Summit',
    description: 'Full-day engineering conference covering distributed databases, APIs, and reliability.',
    venue: 'TechBay Convention Center, Bengaluru',
    category: 'Conference',
    daysOffset: 10,
    price: '149.00',
    totalSeats: 400,
    availableSeats: 145,
  },
  {
    eventCode: 'SF-SPT-2026-03',
    name: 'Premier City Badminton Finals',
    description: 'Championship singles and doubles finals under floodlights.',
    venue: 'National Indoor Stadium, Pune',
    category: 'Sports',
    daysOffset: 14,
    price: '45.00',
    totalSeats: 120,
    availableSeats: 0,
  },
  {
    eventCode: 'SF-THT-2026-04',
    name: 'The Glass Stage Repertory',
    description: 'Three-act modern drama performed by the Touring Stage Collective.',
    venue: 'Royal Heritage Playhouse, Delhi',
    category: 'Theatre',
    daysOffset: 21,
    price: '60.00',
    totalSeats: 180,
    availableSeats: 92,
  },
  {
    eventCode: 'SF-WRK-2026-05',
    name: 'PostgreSQL Concurrency Workshop',
    description: 'Hands-on session exploring transactions, row-level locks, and safe booking flows.',
    venue: 'Innovation Hub Studio B, Hyderabad',
    category: 'Workshop',
    daysOffset: 28,
    price: '0.00',
    totalSeats: 60,
    availableSeats: 24,
  },
  {
    eventCode: 'SF-FST-2026-06',
    name: 'Harbor Lights Music & Food Festival',
    description: 'Weekend waterfront showcase with indie bands and local culinary stalls.',
    venue: 'Marina Waterfront Park, Chennai',
    category: 'Festival',
    daysOffset: 35,
    price: '99.50',
    totalSeats: 500,
    availableSeats: 380,
  },
  {
    eventCode: 'SF-WRK-PAST-07',
    name: 'Archive: Intro to REST APIs',
    description: 'Completed past workshop retained to verify past-event booking restrictions.',
    venue: 'Downtown Learning Center, Ahmedabad',
    category: 'Workshop',
    daysOffset: -4,
    price: '25.00',
    totalSeats: 50,
    availableSeats: 12,
  },
];

async function main(): Promise<void> {
  const config = loadEnv();

  if (config.nodeEnv === 'production') {
    throw new Error('Refusing to seed demo data in production environment.');
  }

  console.log(`Seeding SeatFlux demo events (${config.nodeEnv})...`);

  let inserted = 0;
  let skipped = 0;

  for (const event of DEMO_EVENTS) {
    const result = await query<{ id: string }>(
      `INSERT INTO events (
         event_code,
         name,
         description,
         venue,
         category,
         event_date,
         price,
         total_seats,
         available_seats
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (event_code) DO NOTHING
       RETURNING id`,
      [
        event.eventCode,
        event.name,
        event.description,
        event.venue,
        event.category,
        addDays(event.daysOffset),
        event.price,
        event.totalSeats,
        event.availableSeats,
      ],
    );

    if (result.rowCount === 1) {
      inserted += 1;
    } else {
      skipped += 1;
    }
  }

  console.log(`Seeding complete. Inserted ${inserted} event(s); skipped ${skipped}.`);
}

main()
  .catch((error: unknown) => {
    const rawMessage = error instanceof Error ? error.message : 'Unknown seed error';
    const safeMessage = rawMessage.replace(/postgres(ql)?:\/\/[^\s]+/gi, '[REDACTED_DATABASE_URL]');
    console.error(`Seed failed: ${safeMessage}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
