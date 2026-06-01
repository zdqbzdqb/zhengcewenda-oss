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

# 1. procurement_methods 表已存在，直接用
# 2. 确保 regulation_changelog 表存在
try:
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS regulation_changelog (
        id VARCHAR(36) PRIMARY KEY,
        regulation_id VARCHAR(36),
        document_id VARCHAR(36),
        change_type ENUM('add','update','delete','conflict') NOT NULL,
        title VARCHAR(500),
        content_summary TEXT,
        old_version TEXT,
        new_version TEXT,
        detected_types JSON,
        detected_methods JSON,
        status ENUM('pending','approved','rejected','merged') DEFAULT 'pending',
        reviewed_by VARCHAR(36),
        reviewed_at TIMESTAMP NULL,
        review_notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    """)
    conn.commit()
    print("OK: regulation_changelog table ready")
except Exception as e:
    print(f"regulation_changelog: {e}")

# 3. Insert default types using ACTUAL schema (no 'code' column)
types = [
    ('type-goods', '物资采购', '📦', '办公设备、办公用品、物资等采购', '适用于各类物资、办公用品、设备等采购', '100000', '《政府采购法》', '标准化程度高', 7, '采购申请表,需求清单,预算批复', 'open_tender', 1),
    ('type-service', '服务采购', '🛠️', '咨询服务、物业服务、中介服务等', '适用于各类服务项目采购', '100000', '《政府采购法》', '需求弹性大', 15, '采购申请表,服务需求说明书', 'open_tender', 2),
    ('type-engineering', '工程采购', '🏗️', '工程建设、装修工程、维修工程等', '适用于各类工程项目采购', '400000', '《政府采购法》《招标投标法》', '专业性强', 30, '采购申请表,工程量清单,设计图纸', 'open_tender', 3),
    ('type-it', 'IT采购', '💻', '软件、硬件、网络设备、信息化系统等', '适用于IT设备、软件、系统等采购', '100000', '《政府采购法》', '技术复杂', 14, '采购申请表,技术规格书', 'open_tender', 4),
]
for tid, name, icon, desc, scope, threshold, legal, features, avg, docs, cat, sort in types:
    try:
        cursor.execute("""
            INSERT INTO procurement_types (id, name, icon, description, scope, threshold, legal_basis, features, avg_duration, required_docs, process_category, sort_order)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
            ON DUPLICATE KEY UPDATE name=VALUES(name), icon=VALUES(icon), description=VALUES(description)
        """, (tid, name, icon, desc, scope, threshold, legal, features, avg, docs, cat, sort))
    except Exception as e:
        print(f"Insert type {tid} error: {e}")
conn.commit()
print("OK: 4 default types inserted")

# 4. Insert default methods
methods = [
    ('method-open_tender', 'open_tender', '公开招标', '面向所有合格供应商公开招标', '["type-goods","type-service","type-engineering","type-it"]'),
    ('method-invite_tender', 'invite_tender', '邀请招标', '邀请特定供应商投标', '["type-goods","type-service","type-engineering","type-it"]'),
    ('method-competitive_negotiation', 'competitive_negotiation', '竞争性谈判', '与多家供应商谈判择优', '["type-goods","type-service","type-engineering","type-it"]'),
    ('method-inquiry', 'inquiry', '询价采购', '向供应商询价比较', '["type-goods"]'),
    ('method-single_source', 'single_source', '单一来源', '只能从唯一供应商采购', '["type-goods","type-service","type-engineering","type-it"]'),
]
for mid, code, name, desc, apps in methods:
    try:
        cursor.execute("""
            INSERT INTO procurement_methods (id, code, name, description, applicable_types, sort_order)
            VALUES (%s,%s,%s,%s,%s,%s)
            ON DUPLICATE KEY UPDATE name=VALUES(name)
        """, (mid, code, name, desc, apps, methods.index((mid,code,name,desc,apps))+1))
    except Exception as e:
        print(f"Insert method {mid} error: {e}")
conn.commit()
print("OK: 5 default methods inserted")

# 5. Add category index to process_nodes if not exists
try:
    cursor.execute("ALTER TABLE process_nodes ADD INDEX idx_category (category)")
    conn.commit()
    print("OK: idx_category index added")
except Exception as e:
    if 'Duplicate' in str(e):
        print("OK: idx_category already exists")
    else:
        print(f"idx_category: {e}")

cursor.close()
conn.close()
print("Migration v3.3 DONE")
