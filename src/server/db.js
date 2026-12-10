import mysql from 'mysql2/promise';

let pool;

export function getPool() {
  if (pool) return pool;
  const host = process.env.MYSQL_HOST || '127.0.0.1';
  const port = Number(process.env.MYSQL_PORT || 13306);
  const user = process.env.MYSQL_USER || 'kavis';
  const password = process.env.MYSQL_PASSWORD || 'kavis';
  const database = process.env.MYSQL_DATABASE || 'kavis';
  pool = mysql.createPool({
    host,
    port,
    user,
    password,
    database,
    waitForConnections: true,
    connectionLimit: 10,
    namedPlaceholders: true,
    timezone: 'Z',
    allowPublicKeyRetrieval: true
  });
  return pool;
}

export async function query(sql, params) {
  const [rows] = await getPool().execute(sql, params);
  return rows;
}

export async function withConnection(fn) {
  const connection = await getPool().getConnection();
  try {
    return await fn(connection);
  } finally {
    connection.release();
  }
}

export async function pingDb() {
  await query('SELECT 1 AS ok');
}
