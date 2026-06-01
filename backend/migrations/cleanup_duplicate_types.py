#!/usr/bin/env python3
import mysql.connector

conn = mysql.connector.connect(
    host='localhost',
    port=3306,
    user='root',
    password='1qaz2wsx',
    database='policy_guide'
)
cursor = conn.cursor()

# 删除我迁移脚本新插入的重复数据
cursor.execute("DELETE FROM procurement_types WHERE id LIKE 'type-%'")
conn.commit()
print(f"Deleted {cursor.rowcount} duplicate type-* rows")

# 也删除原有的不规范数据，只保留goods/service/engineering/it/office
# 更新为正确的id（去掉 type- 前缀或改为规范值）
cursor.execute("SELECT id, name FROM procurement_types")
for row in cursor.fetchall():
    print(row)

cursor.close()
conn.close()
