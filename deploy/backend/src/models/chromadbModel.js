import { ChromaClient } from 'chromadb';

let client = null;
let collection = null;

export async function initChroma(collectionName = 'regulations') {
  const host = process.env.CHROMA_HOST || 'localhost';
  const port = process.env.CHROMA_PORT || 8000;
  
  client = new ChromaClient({
    host: `http://${host}:${port}`
  });
  
  try {
    collection = await client.getOrCreateCollection({
      name: collectionName,
      metadata: { description: 'Policy regulations for RAG' }
    });
    console.log('✅ ChromaDB connected and collection ready');
    return collection;
  } catch (error) {
    console.error('❌ ChromaDB connection failed:', error.message);
    throw error;
  }
}

export function getCollection() {
  return collection;
}

export async function addDocuments(docs) {
  if (!collection) await initChroma();
  
  const { ids, documents, metadatas } = docs;
  
  await collection.add({
    ids,
    documents,
    metadatas
  });
  
  return { count: ids.length };
}

export async function search(query, nResults = 5) {
  if (!collection) await initChroma();
  
  const results = await collection.query({
    queryTexts: [query],
    nResults
  });
  
  return results;
}

export async function deleteCollection(collectionName) {
  if (client) {
    await client.deleteCollection({ name: collectionName });
  }
}

export default { initChroma, getCollection, addDocuments, search, deleteCollection };
