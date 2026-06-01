#!/usr/bin/env python3
import mysql.connector
import json

conn = mysql.connector.connect(
    host='localhost',
    port=3306,
    user='root',
    password='1qaz2wsx',
    database='policy_guide'
)
cursor = conn.cursor()

# 修复 applicable_types: 去掉 "type-" 前缀
cursor.execute("SELECT id, code, applicable_types FROM procurement_methods")
for row in cursor.fetchall():
    mid, code, apps = row
    if apps:
        try:
            parsed = json.loads(apps) if isinstance(apps, str) else apps
            fixed = [t.replace('type-', '') for t in parsed]
            print(f"{mid}: {parsed} -> {fixed}")
            cursor.execute(
                "UPDATE procurement_methods SET applicable_types = %s WHERE id = %s",
                (json.dumps(fixed), mid)
            )
            conn.commit()
        except Exception as e:
            print(f"Error processing {mid}: {e}")

# 验证
cursor.execute("SELECT id, code, applicable_types FROM procurement_methods")
for row in cursor.fetchall():
    print(row)

cursor.close()
conn.close()
print("Done")
