import neo4j from 'neo4j-driver';

const driver = neo4j.driver(
  process.env.NEO4J_URI || 'bolt://localhost:7687',
  neo4j.auth.basic(
    process.env.NEO4J_USER || 'neo4j',
    process.env.NEO4J_PASSWORD || 'neo4j_password'
  )
);

export async function getSession() {
  return driver.session();
}

export async function closeDriver() {
  await driver.close();
}

// Test connection
export async function testConnection() {
  try {
    const session = await getSession();
    const result = await session.run('MATCH (n) RETURN count(n) as count LIMIT 1');
    console.log('✅ Neo4j connected successfully');
    await session.close();
    return true;
  } catch (error) {
    console.error('❌ Neo4j connection failed:', error.message);
    return false;
  }
}

export default { getSession, closeDriver, testConnection };
