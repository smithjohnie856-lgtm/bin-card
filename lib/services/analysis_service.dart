import '../models/business_models.dart';
import 'unit_service.dart';

/// Everything the app knows about ONE product, worked out automatically.
/// Prices are typed per pack size (250ml, 1kg ...), stock is counted in a unit
/// (kg, ml, 250ml bottles ...). Both are converted to the smallest unit
/// (ml / g / pcs) so sold quantity and money always match the real units.
class ProductLine {
  final String name;
  /// The unit the stock is counted in (or, without stock, the unit of the price).
  final Measure unitMeasure;
  /// Price of ONE counted unit (worked out from the price list).
  final double price;
  final double opening;
  final double closing;
  final double sold;
  final bool hasInventory;
  final bool hasPrice;
  /// The price entry the calculation is based on (null when only the Inventory Log has the product).
  final Sale? sale;
  /// ALL price entries (pack sizes) of this product.
  final List<Sale> prices;
  /// The Inventory Log row of this product (null when only the Sales Log has it).
  final Inventory? stock;
  /// Closing stock is bigger than opening stock: nothing can be counted as sold.
  final bool closingAboveOpening;
  /// Stock is counted in a different kind of unit than the prices (e.g. kg vs ml).
  final bool unitMismatch;
  const ProductLine({
    required this.name,
    required this.unitMeasure,
    required this.price,
    required this.opening,
    required this.closing,
    required this.sold,
    required this.hasInventory,
    required this.hasPrice,
    required this.sale,
    required this.prices,
    required this.stock,
    required this.closingAboveOpening,
    required this.unitMismatch,
  });
  double get revenue => sold * price;
  double get openingValue => opening * price;
  double get closingValue => closing * price;
  String get unitLabel => unitMeasure.countLabel;
  /// Sold quantity in natural units, e.g. "1.8 l" (empty for plain pieces).
  String get soldNormalized => unitMeasure.family == UnitFamily.count ? '' : UnitService.pretty(sold * unitMeasure.base, unitMeasure.family);
}

class StockCalc {
  /// Same product typed with different capital letters or extra spaces = same product.
  static String key(String name) => name.trim().toLowerCase().replaceAll(RegExp(r'\s+'), ' ');

  /// Sold quantity of one inventory count. Never negative.
  static double soldQty(double opening, double closing) => opening > closing ? opening - closing : 0;

  /// The price entry used to price [stock]: same kind of unit, exact pack size first,
  /// then original prices, then the biggest pack.
  static Sale? reference(List<Sale> entries, {UnitFamily? family, double? stockBase}) {
    var c = family == null ? List<Sale>.from(entries) : entries.where((e) => e.measure.family == family).toList();
    if (c.isEmpty) return null;
    if (stockBase != null) {
      final exact = c.where((e) => (e.measure.base - stockBase).abs() < 1e-9).toList();
      if (exact.isNotEmpty) c = exact;
    }
    final orig = c.where((e) => !e.isCalculated).toList();
    if (orig.isNotEmpty) c = orig;
    c.sort((a, b) => b.measure.base.compareTo(a.measure.base));
    return c.first;
  }

  /// One line per product (inventory order first, then products that only have a price).
  /// [sales] must be newest first (as the database returns them).
  static List<ProductLine> lines(List<Sale> sales, List<Inventory> inventory) {
    final names = <String, String>{};
    final order = <String>[];
    final stockRow = <String, Inventory>{};
    final openBase = <String, double>{};
    final closeBase = <String, double>{};
    for (final i in inventory) {
      final k = key(i.product);
      if (k.isEmpty) continue;
      if (!names.containsKey(k)) {
        names[k] = i.product.trim();
        order.add(k);
        stockRow[k] = i;
      }
      final first = stockRow[k]!.measure;
      final m = i.measure;
      if (m.family != first.family) continue; // can not add ml to kg
      openBase[k] = (openBase[k] ?? 0) + i.openingQty * m.base;
      closeBase[k] = (closeBase[k] ?? 0) + i.closingQty * m.base;
    }
    final priceRows = <String, List<Sale>>{};
    for (final s in sales) {
      final k = key(s.item);
      if (k.isEmpty) continue;
      priceRows.putIfAbsent(k, () => []).add(s);
      if (!names.containsKey(k)) {
        names[k] = s.item.trim();
        order.add(k);
      }
    }
    final out = <ProductLine>[];
    for (final k in order) {
      final entries = priceRows[k] ?? const <Sale>[];
      final inv = stockRow[k];
      final hasInv = inv != null;
      if (hasInv) {
        final m = inv.measure;
        final o = (openBase[k] ?? 0) / m.base;
        final c = (closeBase[k] ?? 0) / m.base;
        final ref = reference(entries, family: m.family, stockBase: m.base);
        final mismatch = entries.isNotEmpty && ref == null;
        final rate = ref == null ? 0.0 : ref.unitPrice / ref.measure.base;
        final price = rate * m.base;
        out.add(ProductLine(
          name: names[k]!,
          unitMeasure: m,
          price: price,
          opening: o,
          closing: c,
          sold: soldQty(o, c),
          hasInventory: true,
          hasPrice: entries.isNotEmpty,
          sale: ref ?? (entries.isEmpty ? null : entries.first),
          prices: entries,
          stock: inv,
          closingAboveOpening: c > o,
          unitMismatch: mismatch,
        ));
      } else {
        // No stock count: only the old typed quantity (records saved before units existed).
        final ref = reference(entries);
        out.add(ProductLine(
          name: names[k]!,
          unitMeasure: ref?.measure ?? const Measure(1, 'pcs'),
          price: ref?.unitPrice ?? 0,
          opening: 0,
          closing: 0,
          sold: ref?.quantity ?? 0,
          hasInventory: false,
          hasPrice: ref != null,
          sale: ref,
          prices: entries,
          stock: null,
          closingAboveOpening: false,
          unitMismatch: false,
        ));
      }
    }
    return out;
  }

  /// Plain number: no ".0" for whole numbers, no trailing zeros.
  static String qty(double x) => UnitService.num(x);
}

class DashboardData {
  final double revenue, openingStock, closingStock, expenses, netProfit, temporaryNetProfit;
  final Map<String,double> salesByProduct, expensesByCategory;
  /// Per product: name, sold, price, revenue (used by every revenue/profit view).
  final List<ProductLine> lines;
  Map<String,double> get financialMetrics => {
    'Total Revenue': revenue,
    'Opening Stock': openingStock,
    'Closing Stock': closingStock,
    'Total Expenses': expenses,
    '1. Net Profit': netProfit,
  };
  /// Share (0..1) of the total revenue that comes from [l].
  double shareOf(ProductLine l) => revenue > 0 ? l.revenue / revenue : 0;
  /// Net profit split by revenue share. Expenses are not recorded per product,
  /// so this is an allocation, not an exact profit per product.
  double profitShare(ProductLine l) => netProfit * shareOf(l);
  DashboardData({required this.revenue,required this.openingStock,required this.closingStock,required this.expenses,required this.netProfit,required this.temporaryNetProfit,required this.salesByProduct,required this.expensesByCategory,required this.lines});
}

class AnalysisService {
  static DashboardData calculate(List<Sale> sales, List<Expense> expenses, List<Inventory> inventory) {
    final lines = StockCalc.lines(sales, inventory);
    final revenue = lines.fold<double>(0,(s,x)=>s+x.revenue);
    // Stock is valued at the selling price from the Sales Log (the Inventory Log has no prices).
    final opening = lines.fold<double>(0,(s,x)=>s+x.openingValue);
    final closing = lines.fold<double>(0,(s,x)=>s+x.closingValue);
    final expenseTotal = expenses.fold<double>(0,(s,x)=>s+x.amount);
    final byProduct=<String,double>{};
    for(final x in lines) { if (x.revenue > 0) byProduct[x.name]=x.revenue; }
    final byCategory=<String,double>{};
    for(final x in expenses) byCategory[x.category]=(byCategory[x.category]??0)+x.amount;
    return DashboardData(revenue:revenue,openingStock:opening,closingStock:closing,expenses:expenseTotal,netProfit:revenue-expenseTotal,temporaryNetProfit:revenue-expenseTotal-closing,salesByProduct:byProduct,expensesByCategory:byCategory,lines:lines);
  }

  static String advice(DashboardData d) {
    if (d.revenue == 0) {
      final missing = d.lines.where((x) => x.hasInventory && !x.hasPrice).map((x) => x.name).toList();
      if (missing.isNotEmpty) return 'Hakuna mauzo yaliyohesabiwa bado. Weka bei kwenye Sales Log kwa: ${missing.join(', ')}.';
      return 'Hakuna mauzo yaliyohesabiwa bado. Weka opening na closing stock kwenye Inventory Log, na bei kwenye Sales Log, ili mfumo uhesabu mauzo.';
    }
    final top = d.lines.where((x) => x.revenue > 0).toList()..sort((a,b)=>b.revenue.compareTo(a.revenue));
    final notSold = d.lines.where((x) => x.hasInventory && x.hasPrice && x.opening > 0 && x.sold == 0).map((x) => x.name).toList();
    final slow = notSold.isEmpty ? '' : ' Bidhaa ambazo hazijauzwa kabisa: ${notSold.join(', ')}.';
    final margin = d.netProfit / d.revenue;
    if (margin < 0) return 'Tahadhari: matumizi yamezidi mapato. Pitia expense categories na punguza gharama zisizo za lazima. Mapato makubwa zaidi yanatoka ${top.first.name}.$slow';
    if (d.temporaryNetProfit < d.netProfit * .5) return 'Stock ya mwisho inaathiri temporary net profit kwa kiasi kikubwa. Fuatilia mzunguko wa stock na mauzo yake.$slow';
    if (margin < .15) return 'Faida ni chanya lakini margin ni ndogo. Fuatilia bei, quantity sold na gharama za uendeshaji kabla ya kuongeza matumizi. Bidhaa inayoongoza: ${top.first.name}.$slow';
    final share = (d.shareOf(top.first) * 100).toStringAsFixed(0);
    final last = top.length > 1 ? ' Bidhaa yenye mauzo madogo zaidi ni ${top.last.name}.' : '';
    return 'Mwelekeo wa mauzo unaongozwa zaidi na ${top.first.name} ($share% ya mapato).$last$slow';
  }
}
