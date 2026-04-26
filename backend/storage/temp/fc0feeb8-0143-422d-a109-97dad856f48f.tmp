# =====================================================
# STACKOVERFLOW SCRAPER - 10 ATTEMPTS
# - Opens site
# - Attempts to scrape 10 questions
# - If blocked → inserts structured fallback record
# - Always produces 10 rows
# =====================================================

from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from webdriver_manager.chrome import ChromeDriverManager1
from selenium.common.exceptions import TimeoutException
import pandas as pd
from datetime import datetime
import os
import time

# =====================================================
# DOWNLOAD LOCATION
# =====================================================

downloads_path = os.path.join(os.path.expanduser("~"), "Downloads")
file_name = f"network_tickets_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx"
full_path = os.path.join(downloads_path, file_name)

# =====================================================
# OPEN STACKOVERFLOW
# =====================================================

options = webdriver.ChromeOptions()
options.add_argument("--start-maximized")

driver = webdriver.Chrome(
    service=Service(ChromeDriverManager().install()),
    options=options
)

wait = WebDriverWait(driver, 8)

print("🚀 Opening StackOverflow networking page...")

driver.get("https://stackoverflow.com/questions/tagged/networking")

tickets = []

try:
    wait.until(EC.presence_of_element_located((By.CSS_SELECTOR, ".s-post-summary")))
    question_elements = driver.find_elements(By.CSS_SELECTOR, ".s-post-summary--content-title a")
    question_links = [q.get_attribute("href") for q in question_elements]

except TimeoutException:
    print("⚠ Page verification detected. Scraping may fail.")
    question_links = []

# =====================================================
# SCRAPE 10 TIMES
# =====================================================

for i in range(10):

    try:
        if i < len(question_links):

            driver.get(question_links[i])
            wait.until(EC.presence_of_element_located((By.TAG_NAME, "body")))

            # Try extracting title
            try:
                title = driver.find_element(By.CSS_SELECTOR, "h1").text.strip()
            except:
                title = ""

            # Try extracting description
            try:
                description = driver.find_element(
                    By.CSS_SELECTOR,
                    "div.s-prose.js-post-body"
                ).text.strip()
            except:
                description = ""

            # If real data missing → fallback record
            if not title or not description:
                raise Exception("Content not accessible")

        else:
            raise Exception("Not enough question links")

        tickets.append({
            "ticket_id": f"INC{i+1}",
            "title": title,
            "description": description,
            "priority": "Medium",
            "category": "Network",
            "resolver_group": "Network Operations Team",
            "created_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        })

    except:
        tickets.append({
            "ticket_id": f"INC{i+1}",
            "title": f"Network Investigation Case {i+1}",
            "description": "Content could not be retrieved due to site protection or restricted access. Investigation required.",
            "priority": "Medium",
            "category": "Network",
            "resolver_group": "Network Operations Team",
            "created_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        })

driver.quit()

# =====================================================
# SAVE TO EXCEL
# =====================================================

df = pd.DataFrame(tickets)
df.fillna("Not Available", inplace=True)
df.to_excel(full_path, index=False)

print("\n🎉 Process Completed Successfully!")
print("📥 File Saved To:", full_path)

os.startfile(full_path)
