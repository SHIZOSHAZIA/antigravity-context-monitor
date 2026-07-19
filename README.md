# 🌌 Antigravity Context Monitor

Публичный кроссплатформенный плагин для **Google Antigravity IDE**, предоставляющий визуальный веб-дашборд для мониторинга контекста диалога, вызовов инструментов и цепочки внутренних мыслей (Thinking Chain / Reasoning) ИИ-ассистента в реальном времени.

![Visual Dashboard](https://img.shields.io/badge/Antigravity-Plugin-00f0ff?style=for-the-badge)
![Python 3](https://img.shields.io/badge/Python-3-3776AB?style=for-the-badge&logo=python&logoColor=white)
![No Dependencies](https://img.shields.io/badge/Dependencies-Zero-green?style=for-the-badge)

---

## ✨ Возможности

- **Мониторинг цепочки рассуждений (Thoughts / Reasoning)**: Отображает скрытые мысли ассистента в реальном времени, помогая понять логику ИИ на каждом шаге.
- **Детализация вызовов инструментов (Tool Calls)**: Показывает, какой инструмент был вызван, с какими аргументами (с форматированием JSON) и какой результат он вернул.
- **Живое обновление (Live Sync)**: Автоматически опрашивает локальную базу данных IDE и мгновенно выводит новые шаги по мере их выполнения агентом.
- **История диалогов**: Сканирует папку IDE и позволяет просматривать историю любых прошлых сессий чата.
- **Премиальный UI**: Современная тёмная тема с элементами Glassmorphism, адаптивной версткой и красивыми спойлерами для скрытия длинных текстов рассуждений.
- **Портативность (Zero-Dependency)**: Работает на встроенном Python 3 без необходимости установки сторонних библиотек и `pip install`.

---

## 🚀 Установка

Установка плагина в Antigravity IDE выполняется очень просто.

### Шаг 1: Размещение плагина в папке IDE

Скопируйте (или склонируйте) папку `antigravity-context-monitor` в глобальную директорию плагинов Antigravity IDE:

* **Windows**:
  Скопируйте папку в `C:\Users\<Ваше_Имя>\.gemini\config\plugins\antigravity-context-monitor`
  
  *Или вы можете создать символическую ссылку через PowerShell от имени Администратора:*
  ```powershell
  cmd /c mklink /d "C:\Users\<Ваше_Имя>\.gemini\config\plugins\antigravity-context-monitor" "D:\PATH\TO\antigravity-context-monitor"
  ```

* **Linux / macOS**:
  Скопируйте папку в `~/.gemini/config/plugins/antigravity-context-monitor`
  
  *Или создайте символическую ссылку:*
  ```bash
  ln -s /path/to/antigravity-context-monitor ~/.gemini/config/plugins/antigravity-context-monitor
  ```

---

## 🏃 Запуск

1. Перейдите в папку плагина.
2. Запустите скрипт запуска в зависимости от вашей ОС:
   * **Windows**: Запустите двойным кликом файл `run-monitor.bat`
   * **Linux / macOS**: Запустите скрипт через терминал:
     ```bash
     chmod +x run-monitor.sh
     ./run-monitor.sh
     ```
3. Откройте в браузере страницу **[http://localhost:14888](http://localhost:14888)**.
4. Выберите нужный диалог в левой панели.
5. Включите переключатель **Live Sync** в верхнем правом углу для автоматического обновления ленты в реальном времени!

---

## 📂 Структура проекта

* `plugin.json` — Манифест плагина для Antigravity IDE.
* `server.py` — Кроссплатформенный веб-сервер на Python. Реализует API для чтения SQLite-баз разговоров IDE и парсинг бинарного формата Protobuf.
* `index.html` — Разметка веб-интерфейса дашборда.
* `style.css` — Стилизация интерфейса в стиле Premium Dark.
* `app.js` — Интерактивная логика фронтенда и Live-синхронизация.
* `run-monitor.bat` / `run-monitor.sh` — Скрипты для быстрого запуска.

---

## 📄 Лицензия

Этот проект распространяется под лицензией MIT.
