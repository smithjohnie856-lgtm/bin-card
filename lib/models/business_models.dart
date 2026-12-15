import '../services/unit_service.dart';

/// One price entry for ONE pack size of a product (e.g. Pumpkin Seed Oil 250ml = 15,000).
/// A product can have several entries (250ml, 125ml, ...). The quantity sold is NOT typed here: it is
/// calculated from the Inventory Log (opening - closing) by [StockCalc].
class Sale {
  final int? id;
  final String date;
  final String item;
  /// Selling price of ONE pack of size [packAmount] [packUnit].
  final double unitPrice;
  /// Old field (records saved before units existed): 'unit' or 'pack'.
  final String saleUnit;
  /// Pack size as typed (250 in "250ml") and its unit (ml, l, g, kg, pcs, pack).
  /// [packUnit] is null for old records: they count as 1 piece.
  final double packAmount;
  final String? packUnit;
  /// 'original' = price typed by the business, 'calculated@250ml' = worked out by the
  /// system from the original 250ml price (half of 250ml, ...).
  final String priceBasis;
  /// Only used by records saved before the automatic calculation existed.
  final double quantity;
  final double productUnitCost;
  const Sale({this.id, required this.date, required this.item, required this.unitPrice, this.saleUnit = 'unit', this.packAmount = 1, this.packUnit, this.priceBasis = 'original', this.quantity = 0, this.productUnitCost = 0});

  Measure get measure => (packUnit != null && packUnit!.isNotEmpty)
      ? Measure(packAmount, packUnit!)
      : Measure(1, saleUnit == 'pack' ? 'pack' : 'pcs');
  bool get isCalculated => priceBasis.startsWith('calculated');
  /// The original pack size a calculated price was worked out from ("250ml"), if known.
  Measure? get sourceMeasure {
    final i = priceBasis.indexOf('@');
    return i < 0 ? null : UnitService.parse(priceBasis.substring(i + 1));
  }

  Sale copyWith({int? id, double? unitPrice, double? packAmount, String? packUnit, String? priceBasis}) => Sale(
        id: id ?? this.id,
        date: date,
        item: item,
        unitPrice: unitPrice ?? this.unitPrice,
        saleUnit: saleUnit,
        packAmount: packAmount ?? this.packAmount,
        packUnit: packUnit ?? this.packUnit,
        priceBasis: priceBasis ?? this.priceBasis,
        quantity: quantity,
        productUnitCost: productUnitCost,
      );

  Map<String, Object?> toMap() => {'id': id, 'date': date, 'item': item, 'unit_price': unitPrice, 'sale_unit': saleUnit, 'pack_amount': packAmount, 'pack_unit': packUnit, 'price_basis': priceBasis, 'quantity': quantity, 'product_unit_cost': productUnitCost};
  factory Sale.fromMap(Map<String, Object?> m) => Sale(
        id: m['id'] as int?,
        date: (m['date'] as String?) ?? '',
        item: (m['item'] as String?) ?? '',
        unitPrice: (m['unit_price'] as num?)?.toDouble() ?? 0,
        saleUnit: ((m['sale_unit'] as String?) ?? 'unit') == 'pack' ? 'pack' : 'unit',
        packAmount: (m['pack_amount'] as num?)?.toDouble() ?? 1,
        packUnit: (m['pack_unit'] as String?)?.isEmpty ?? true ? null : m['pack_unit'] as String?,
        priceBasis: ((m['price_basis'] as String?) ?? 'original').startsWith('calculated') ? m['price_basis'] as String : 'original',
        quantity: (m['quantity'] as num?)?.toDouble() ?? 0,
        productUnitCost: (m['product_unit_cost'] as num?)?.toDouble() ?? 0,
      );
}

class Expense {
  final int? id;
  final String date;
  final String category;
  final String description;
  final double amount;
  final String paymentMethod;
  const Expense({this.id, required this.date, required this.category, required this.description, required this.amount, required this.paymentMethod});
  Map<String, Object?> toMap() => {'id': id, 'date': date, 'category': category, 'description': description, 'amount': amount, 'payment_method': paymentMethod};
  factory Expense.fromMap(Map<String, Object?> m) => Expense(id: m['id'] as int?, date: m['date'] as String, category: m['category'] as String, description: m['description'] as String, amount: (m['amount'] as num).toDouble(), paymentMethod: m['payment_method'] as String);
}

/// Stock count of one product: name, the unit it is counted in, opening stock
/// and closing stock. Everything else (sold quantity, value) is calculated by [StockCalc].
class Inventory {
  final int? id;
  final String product;
  final double openingQty;
  final double closingQty;
  /// Unit the quantities are counted in: "kg", "g", "l", "ml", "pcs", "pack",
  /// or a pack size such as "250ml" (every counted piece is a 250ml bottle).
  final String stockUnit;
  const Inventory({this.id, required this.product, required this.openingQty, required this.closingQty, this.stockUnit = 'pcs'});
  Measure get measure => UnitService.parse(stockUnit) ?? const Measure(1, 'pcs');
  Map<String, Object?> toMap() => {'id': id, 'product': product, 'opening_qty': openingQty, 'closing_qty': closingQty, 'stock_unit': stockUnit};
  factory Inventory.fromMap(Map<String, Object?> m) => Inventory(
        id: m['id'] as int?,
        product: (m['product'] as String?) ?? '',
        openingQty: (m['opening_qty'] as num?)?.toDouble() ?? 0,
        closingQty: (m['closing_qty'] as num?)?.toDouble() ?? 0,
        stockUnit: ((m['stock_unit'] as String?) ?? '').isEmpty ? 'pcs' : m['stock_unit'] as String,
      );
}

/// A saved snapshot of the whole business state (sales + expenses + inventory)
/// captured at a point in time, e.g. before a log is cleared or before the
/// user starts a fresh record. Keeps historical calculations accessible
/// (previewable and exportable to PDF) even after the working logs are reset.
class ArchiveRecord {
  final int? id;
  final String title;
  final String createdAt;
  final String data; // JSON-encoded {sales:[], expenses:[], inventory:[]}
  const ArchiveRecord({this.id, required this.title, required this.createdAt, required this.data});
  Map<String, Object?> toMap() => {'id': id, 'title': title, 'created_at': createdAt, 'data': data};
  factory ArchiveRecord.fromMap(Map<String, Object?> m) => ArchiveRecord(id: m['id'] as int?, title: m['title'] as String, createdAt: m['created_at'] as String, data: m['data'] as String);
}
