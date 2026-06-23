const admin = require('firebase-admin');

// IMPORTANT: You need to download your Service Account Key from Firebase Console
// Project Settings > Service Accounts > Generate New Private Key
// Save it in the same directory as this script and rename it to 'serviceAccountKey.json'

try {
  const serviceAccount = require('./serviceAccountKey.json');
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
} catch (error) {
  console.error("Error: Missing serviceAccountKey.json");
  console.log("Please download your service account key from Firebase Console -> Project Settings -> Service Accounts.");
  console.log("Save it as 'serviceAccountKey.json' in this directory.");
  process.exit(1);
}

const db = admin.firestore();

async function migrateExpenses() {
  console.log("Starting migration of global expenses to user subcollections...");
  
  try {
    const expensesRef = db.collection('expenses');
    const snapshot = await expensesRef.get();
    
    if (snapshot.empty) {
      console.log('No expenses found in the global collection.');
      return;
    }

    let count = 0;
    
    // Batch operations for efficiency and atomicity
    let batch = db.batch();
    let batchCount = 0;

    for (const doc of snapshot.docs) {
      const data = doc.data();
      const userId = data.userId || data.uid;
      
      if (!userId) {
        console.warn(`Warning: Expense ${doc.id} has no userId. Skipping.`);
        continue;
      }

      // Create reference to new location
      const newUserExpenseRef = db.collection('users').doc(userId).collection('expenses').doc(doc.id);
      
      // Set data in new location (ensure uid and userId are both present for compatibility)
      const newData = {
        ...data,
        uid: userId,
        userId: userId
      };
      
      batch.set(newUserExpenseRef, newData);
      
      // Delete old document
      batch.delete(doc.ref);
      
      count++;
      batchCount++;

      // Firestore batches have a limit of 500 operations. 
      // 1 set + 1 delete = 2 ops per document. Limit is 250 documents per batch.
      if (batchCount >= 200) {
        await batch.commit();
        console.log(`Committed batch of ${batchCount} documents...`);
        batch = db.batch(); // Start a new batch
        batchCount = 0;
      }
    }

    // Commit any remaining operations
    if (batchCount > 0) {
      await batch.commit();
      console.log(`Committed final batch of ${batchCount} documents.`);
    }

    console.log(`Migration complete! Successfully migrated ${count} expenses.`);
    
  } catch (error) {
    console.error("Migration failed:", error);
  }
}

migrateExpenses();
