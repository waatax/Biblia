# -*- coding: utf-8 -*-
"""Biblia 原文神學核心詞庫（378 筆：舊約希伯來文 189 + 新約希臘文 189）資料模組包。"""

from .cat_01_god import ENTRIES as CAT_01
from .cat_02_covenant import ENTRIES as CAT_02
from .cat_03_christology import ENTRIES as CAT_03
from .cat_04_spirit import ENTRIES as CAT_04
from .cat_05_sin import ENTRIES as CAT_05
from .cat_06_worship import ENTRIES as CAT_06
from .cat_07_revelation import ENTRIES as CAT_07
from .cat_08_discipleship import ENTRIES as CAT_08
from .cat_09_church import ENTRIES as CAT_09
from .cat_10_creation import ENTRIES as CAT_10
from .cat_11_eschatology import ENTRIES as CAT_11
from .cat_12_warfare import ENTRIES as CAT_12

CATEGORIES = [
    ("神的屬性與聖名", CAT_01),
    ("聖約、救贖與稱義", CAT_02),
    ("基督論與彌賽亞職分", CAT_03),
    ("聖靈、重生與成聖", CAT_04),
    ("罪惡、審判與悔改", CAT_05),
    ("敬拜、祭祀與聖殿", CAT_06),
    ("啟示、話語與律法", CAT_07),
    ("信心、禱告與門徒品格", CAT_08),
    ("教會、國度與宣教", CAT_09),
    ("創造、人論與生命", CAT_10),
    ("末世、復活與永恆", CAT_11),
    ("屬靈爭戰、醫治與祝福", CAT_12),
]
